// How audio similarity changes a song's chance. Pure, so it can be tested and explained.
import type { AudioIndex } from "#server/utils/audio/index-cache"
import type { AudioSettings } from "#shared/utils/audio"

// A taste score this high (a liked song) counts as a full-strength favourite.
const FULL_STRENGTH_SCORE = 4
// Only the strongest favourites are compared, to bound the work per pick.
const MAX_CANDIDATE_REFERENCES = 100
// Below this many analysed songs the catalogue cannot say what is unusually alike.
export const MIN_ANALYSED = 20
// Favourites needed for each extra one a song is compared with.
const REFERENCES_PER_COMPARISON = 3
const SKIPPED_WEIGHT = 0.5

export type AudioFallback = "not-enough-analysed" | "not-enough-favourites" | "track-not-analysed"

export interface AudioExplanation {
	available: boolean
	fallback?: AudioFallback
	// Weighted closeness to the favourites, 0 to 1.
	match?: number
	// Where that puts the song among the listener's candidates, 0 to 1.
	rank?: number
	references?: { trackId: string; similarity: number; percentile: number; strength: number }[]
	negative?: { trackId: string; similarity: number; percentile: number; kind: "disliked" | "skipped"; factor: number }
	repetition?: { trackId: string; similarity: number; factor: number }
	// What the chance is multiplied by when audio is used.
	multiplier: number
}

export interface AudioScorer {
	explain: (trackId: string) => AudioExplanation
	referenceCount: number
}

const clamp = (value: number, minimum: number, maximum: number) => Math.min(maximum, Math.max(minimum, value))

const fallbackScorer = (fallback: AudioFallback, referenceCount = 0): AudioScorer => ({
	explain: () => ({ available: false, fallback, multiplier: 1 }),
	referenceCount,
})

export function createAudioScorer({ index, settings, tasteScores, dislikedIds, skipCounts, candidateIds, recentIds }: {
	index: AudioIndex
	settings: AudioSettings
	tasteScores: ReadonlyMap<string, number>
	dislikedIds: ReadonlySet<string>
	// Early skips per song.
	skipCounts: ReadonlyMap<string, number>
	// Every song that could be picked.
	candidateIds: string[]
	// Played in the last day or still queued.
	recentIds: ReadonlySet<string>
}): AudioScorer {
	if (index.size < MIN_ANALYSED) return fallbackScorer("not-enough-analysed")

	// Strongest first, so of nearly identical recordings the best loved one stands for them all.
	const favourites = [...tasteScores]
		.filter(([id, score]) => score > 0 && !dislikedIds.has(id) && index.has(id))
		.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
	const references: { id: string; strength: number }[] = []
	for (const [id, score] of favourites) {
		if (references.some((other) => index.similarity(id, other.id)! >= settings.nearDuplicate)) continue
		references.push({ id, strength: clamp(score / FULL_STRENGTH_SCORE, 0, 1) })
		if (references.length >= MAX_CANDIDATE_REFERENCES) break
	}
	if (references.length < settings.minReferences) return fallbackScorer("not-enough-favourites", references.length)
	const compared = clamp(Math.floor(references.length / REFERENCES_PER_COMPARISON), 1, settings.maxReferences)

	const negatives = [
		...[...dislikedIds].map((id) => ({ id, kind: "disliked" as const, weight: 1 })),
		...[...skipCounts]
			// A skipped song the listener otherwise likes says nothing against songs like it.
			.filter(([id, count]) => count >= settings.negativeSkips && !dislikedIds.has(id) && (tasteScores.get(id) ?? 0) <= 0)
			.map(([id]) => ({ id, kind: "skipped" as const, weight: SKIPPED_WEIGHT })),
	].filter((entry) => index.has(entry.id))

	const closest = (trackId: string) => {
		const scored = references
			.filter((reference) => reference.id !== trackId)
			.map((reference) => {
				const similarity = index.similarity(trackId, reference.id)!
				return { trackId: reference.id, similarity, percentile: index.percentile(similarity), strength: reference.strength }
			})
		// Evidence of sounding like something liked: how far above the typical pair, times how much it is liked.
		const evidence = (entry: (typeof scored)[number]) => entry.strength * (entry.percentile - 0.5)
		const top = scored.sort((a, b) => evidence(b) - evidence(a) || b.percentile - a.percentile).slice(0, compared)
		const match = 0.5 + top.reduce((sum, entry) => sum + evidence(entry), 0) / Math.max(1, top.length)
		return { top, match, best: Math.max(0, ...scored.map((entry) => entry.percentile)) }
	}

	const matches = new Map<string, ReturnType<typeof closest>>()
	for (const id of candidateIds) if (index.has(id)) matches.set(id, closest(id))
	const sorted = [...matches.values()].map((entry) => entry.match).sort((a, b) => a - b)
	// Ties share the middle of their range.
	const rankOf = (match: number) => {
		if (sorted.length < 2) return 0.5
		const first = sorted.findIndex((value) => value >= match)
		let last = first
		while (last + 1 < sorted.length && sorted[last + 1] === match) last++
		return (first + last) / 2 / (sorted.length - 1)
	}

	return {
		referenceCount: references.length,
		explain: (trackId) => {
			const own = matches.get(trackId)
			if (!own) return { available: false, fallback: "track-not-analysed", multiplier: 1 }
			const rank = rankOf(own.match)
			const explanation: AudioExplanation = { available: true, match: own.match, rank, references: own.top, multiplier: 1 }
			let multiplier = settings.influence ** (2 * rank - 1)

			let negativeFactor = 1
			for (const entry of negatives) {
				if (entry.id === trackId) continue
				const similarity = index.similarity(trackId, entry.id)!
				const percentile = index.percentile(similarity)
				// Held back only when closer to the disliked song than to any favourite.
				if (percentile <= settings.negativeFrom || percentile <= own.best) continue
				const factor = settings.influence ** -(entry.weight * (percentile - settings.negativeFrom) / (1 - settings.negativeFrom))
				if (factor >= negativeFactor) continue
				negativeFactor = factor
				explanation.negative = { trackId: entry.id, similarity, percentile, kind: entry.kind, factor }
			}
			multiplier = clamp(multiplier * negativeFactor, 1 / settings.influence, settings.influence)

			for (const id of recentIds) {
				const similarity = id === trackId ? null : index.similarity(trackId, id)
				if (similarity === null || similarity < settings.nearDuplicate) continue
				if (explanation.repetition && explanation.repetition.similarity >= similarity) continue
				explanation.repetition = { trackId: id, similarity, factor: settings.repetitionFactor }
			}
			// Influence 1 switches audio off altogether, repetition included.
			if (settings.influence > 1) multiplier *= explanation.repetition?.factor ?? 1
			explanation.multiplier = multiplier
			return explanation
		},
	}
}
