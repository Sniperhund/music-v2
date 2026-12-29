// The one audio model, pinned: CLAP (music and speech). Used only by the worker process.
import { spawn } from "node:child_process"
import { createHash } from "node:crypto"
import { createReadStream, createWriteStream } from "node:fs"
import { mkdir, rename, rm, stat } from "node:fs/promises"
import path from "node:path"
import { Readable } from "node:stream"
import { pipeline } from "node:stream/promises"
import { meanOfUnit } from "#server/audio/vectors"
import { AUDIO_MODEL_REPO, AUDIO_MODEL_REVISION, AUDIO_SAMPLE_RATE, AUDIO_WINDOW_SECONDS } from "#shared/utils/audio"

const MODEL_FILES = [
	{ path: "config.json", sha256: "82a388031546d4dd20069ed73a39990baf033fa5f3b057386bc05ed09ece3322" },
	{ path: "preprocessor_config.json", sha256: "9739f58296aa6f9ac18008fd0150fb2649bc554985fbde86d0a4041c882ac753" },
	{ path: "onnx/audio_model.onnx", sha256: "3ecc72d27740e2a09ced20cf22fd6244122e5e506008763a0f368b3b4ff6eac8" },
]

async function sha256(file: string) {
	const hash = createHash("sha256")
	await pipeline(createReadStream(file), hash)
	return hash.digest("hex")
}

/** Downloads any missing file of the pinned revision into `directory`, checking its hash. */
export async function ensureModel(directory: string, log: (message: string) => void = () => {}) {
	for (const file of MODEL_FILES) {
		const target = path.join(directory, AUDIO_MODEL_REPO, file.path)
		if (await stat(target).catch(() => null)) continue
		log(`Downloading ${file.path}`)
		await mkdir(path.dirname(target), { recursive: true })
		const response = await fetch(`https://huggingface.co/${AUDIO_MODEL_REPO}/resolve/${AUDIO_MODEL_REVISION}/${file.path}`)
		if (!response.ok || !response.body) throw new Error(`Unable to download ${file.path}: HTTP ${response.status}`)
		const partial = `${target}.part`
		await pipeline(Readable.fromWeb(response.body as any), createWriteStream(partial))
		const actual = await sha256(partial)
		if (actual !== file.sha256) {
			await rm(partial, { force: true })
			throw new Error(`Hash mismatch for ${file.path}: got ${actual}`)
		}
		await rename(partial, target)
	}
}

/** Mono 32-bit float samples, decoded by ffmpeg at low priority inherited from the worker. */
export function decodeAudio(file: string, signal?: AbortSignal) {
	return new Promise<Float32Array>((resolve, reject) => {
		const ffmpeg = spawn("ffmpeg", ["-v", "error", "-nostdin", "-threads", "1", "-i", file, "-vn", "-ac", "1", "-ar", String(AUDIO_SAMPLE_RATE), "-f", "f32le", "-"], { signal })
		const chunks: Buffer[] = []
		let errors = ""
		ffmpeg.stdout.on("data", (chunk) => chunks.push(chunk))
		ffmpeg.stderr.on("data", (chunk) => (errors = (errors + chunk).slice(-500)))
		ffmpeg.on("error", reject)
		ffmpeg.on("close", (code) => {
			if (code !== 0) return reject(new Error(`ffmpeg failed: ${errors.trim() || `exit ${code}`}`))
			const data = Buffer.concat(chunks)
			// Copied, as a Buffer need not be aligned for 32-bit access.
			resolve(new Float32Array(data.buffer.slice(data.byteOffset, data.byteOffset + data.length - (data.length % 4))))
		})
	})
}

/**
 * Consecutive windows over the whole track. A remainder longer than half a window gets one more
 * window ending at the last sample; a shorter one is left out.
 */
export function windows(signal: Float32Array, size = AUDIO_SAMPLE_RATE * AUDIO_WINDOW_SECONDS) {
	if (signal.length <= size) return [signal]
	const starts: number[] = []
	for (let start = 0; start + size <= signal.length; start += size) starts.push(start)
	if (signal.length - (starts.at(-1)! + size) > size / 2) starts.push(signal.length - size)
	return starts.map((start) => signal.subarray(start, start + size))
}

export async function loadModel(directory: string, threads: number) {
	const { AutoProcessor, ClapAudioModelWithProjection, env } = await import("@huggingface/transformers")
	env.localModelPath = `${path.resolve(directory)}/`
	env.allowRemoteModels = false
	env.useFSCache = false
	const processor = await AutoProcessor.from_pretrained(AUDIO_MODEL_REPO)
	const model = await ClapAudioModelWithProjection.from_pretrained(AUDIO_MODEL_REPO, {
		dtype: "fp32",
		device: "cpu",
		session_options: { intraOpNumThreads: threads, interOpNumThreads: 1, enableCpuMemArena: false },
	})
	return {
		/** One vector per track: the average of its windows' unit vectors. */
		async embed(signal: Float32Array, between?: () => Promise<void>) {
			const parts = windows(signal)
			const vectors: Float32Array[] = []
			for (const part of parts) {
				const inputs = await (processor as any)(part)
				const { audio_embeds } = await model(inputs)
				vectors.push(Float32Array.from(audio_embeds.data as Float32Array))
				// Inference blocks this process, so timers only run between windows.
				await between?.()
			}
			return { vector: meanOfUnit(vectors), windows: parts.length }
		},
		dispose: () => model.dispose(),
	}
}
