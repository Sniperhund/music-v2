// The catalogue's vectors in memory, ready for exact cosine similarity.
import { centreAndNormalize, dot, unpackVector } from "#server/audio/vectors"
import { AudioAnalysis } from "#server/models/audio-analysis"
import { Track } from "#server/models/track"
import { AUDIO_DIMENSIONS, AUDIO_MODEL_VERSION } from "#shared/utils/audio"

// Calibration uses at most this many pairs, evenly spread over all of them.
const CALIBRATION_PAIRS = 100_000
const QUANTILES = 1000
const MAX_ROWS = 1000
const CHECK_MS = 30_000
const RELOAD_MS = 5 * 60_000

export interface AudioIndex {
	ids: string[]
	size: number
	has: (id: string) => boolean
	/** Cosine of the two centred vectors, or null if either track is not analysed. Keeps the second's row. */
	similarity: (a: string, b: string) => number | null
	/** The share of the catalogue's song pairs less alike than this, 0 to 1. */
	percentile: (similarity: number) => number
	nearest: (id: string, limit: number) => { id: string; similarity: number; percentile: number }[]
}

/** Builds the index from raw track vectors. */
export function buildAudioIndex(entries: { id: string; vector: Float32Array }[]): AudioIndex {
	const ids = entries.map((entry) => entry.id)
	const positions = new Map(ids.map((id, index) => [id, index]))
	const vectors = centreAndNormalize(entries.map((entry) => entry.vector))
	const rows = new Map<number, Float32Array>()
	// One track's similarity to every other, kept for the tracks asked about repeatedly.
	const row = (index: number) => {
		let values = rows.get(index)
		if (values) return values
		values = new Float32Array(vectors.length)
		for (let i = 0; i < vectors.length; i++) values[i] = dot(vectors[index]!, vectors[i]!)
		// The oldest goes first, so a large catalogue cannot fill the memory.
		if (rows.size >= MAX_ROWS) rows.delete(rows.keys().next().value!)
		rows.set(index, values)
		return values
	}

	const size = ids.length
	const pairs = (size * (size - 1)) / 2
	const step = Math.max(1, Math.ceil(pairs / CALIBRATION_PAIRS))
	const sample: number[] = []
	let pair = 0
	for (let i = 0; i < size; i++) {
		for (let j = i + 1; j < size; j++) {
			if (pair++ % step === 0) sample.push(dot(vectors[i]!, vectors[j]!))
		}
	}
	const sorted = Float32Array.from(sample).sort()
	const quantiles = sorted.length
		? Float32Array.from({ length: QUANTILES + 1 }, (_, i) => sorted[Math.round((i / QUANTILES) * (sorted.length - 1))]!)
		: new Float32Array()

	const percentile = (similarity: number) => {
		if (!quantiles.length) return 0.5
		let low = 0
		let high = quantiles.length
		while (low < high) {
			const middle = (low + high) >> 1
			if (quantiles[middle]! <= similarity) low = middle + 1
			else high = middle
		}
		return low / quantiles.length
	}

	return {
		ids,
		size,
		has: (id) => positions.has(id),
		similarity: (a, b) => {
			const first = positions.get(a)
			const second = positions.get(b)
			return first === undefined || second === undefined ? null : row(second)[first]!
		},
		percentile,
		nearest: (id, limit) => {
			const index = positions.get(id)
			if (index === undefined) return []
			const values = row(index)
			return ids
				.map((other, i) => ({ id: other, similarity: values[i]! }))
				.filter((entry) => entry.id !== id)
				.sort((a, b) => b.similarity - a.similarity)
				.slice(0, limit)
				.map((entry) => ({ ...entry, percentile: percentile(entry.similarity) }))
		},
	}
}

/** Only results of the current model, made from the audio the track has now. */
async function loadEntries() {
	const [tracks, analyses] = await Promise.all([
		Track.find().select("fileDir").lean<any[]>(),
		AudioAnalysis.find({ model: AUDIO_MODEL_VERSION }).select("trackId fileDir embedding").sort({ trackId: 1 }).lean<any[]>(),
	])
	const fileDirs = new Map(tracks.map((track) => [String(track._id), track.fileDir]))
	return analyses.flatMap((analysis) => {
		if (fileDirs.get(String(analysis.trackId)) !== analysis.fileDir) return []
		// Lean documents hold binary as a BSON Binary.
		const data: Uint8Array = analysis.embedding?.buffer instanceof Uint8Array ? analysis.embedding.buffer : analysis.embedding
		const vector = unpackVector(data)
		return vector.length === AUDIO_DIMENSIONS ? [{ id: String(analysis.trackId), vector }] : []
	})
}

async function signature() {
	const [count, latest] = await Promise.all([
		AudioAnalysis.countDocuments({ model: AUDIO_MODEL_VERSION }),
		AudioAnalysis.findOne({ model: AUDIO_MODEL_VERSION }).sort({ analyzedAt: -1 }).select("analyzedAt").lean<any>(),
	])
	return `${count}:${latest?.analyzedAt?.getTime() ?? 0}`
}

let cached: { index: Promise<AudioIndex>; signature: string; loadedAt: number; checkedAt: number } | null = null
let pending: Promise<AudioIndex> | null = null
let generation = 0

/** For tracks added, replaced or deleted by this process. Other changes are seen within half a minute. */
export function invalidateAudioIndex() {
	generation++
	cached = null
	pending = null
}

export function getAudioIndex(): Promise<AudioIndex> {
	const now = Date.now()
	if (cached && now - cached.checkedAt < CHECK_MS && now - cached.loadedAt < RELOAD_MS) return cached.index
	if (pending) return pending
	const started = generation
	const load = (async () => {
		const current = await signature()
		if (cached && cached.signature === current && now - cached.loadedAt < RELOAD_MS) {
			cached.checkedAt = now
			return cached.index
		}
		const index = Promise.resolve(buildAudioIndex(await loadEntries()))
		// Not kept if something was invalidated while it loaded.
		if (generation === started) cached = { index, signature: current, loadedAt: now, checkedAt: now }
		return index
	})()
	pending = load
	const done = () => {
		if (pending === load) pending = null
	}
	load.then(done, done)
	return load
}
