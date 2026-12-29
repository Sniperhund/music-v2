// Starts the analysis worker when there is work, and stops it with the app.
import { fork, type ChildProcess } from "node:child_process"
import { existsSync } from "node:fs"
import path from "node:path"
import { invalidateAudioIndex } from "#server/utils/audio/index-cache"
import { getWorkerStatus } from "#server/utils/audio/lock"
import { hasClaimableJobs, syncAudioJobs } from "#server/utils/audio/queue"
import { isAudioWorkerEnabled } from "#server/utils/audio/worker-config"

const MAX_BACKOFF_MS = 30 * 60_000

let child: ChildProcess | null = null
let failures = 0
let notBefore = 0
let checking: Promise<void> | null = null

export const audioWorkerEnabled = () => isAudioWorkerEnabled(!import.meta.dev)

function workerPath() {
	const configured = process.env.NUXT_AUDIO_WORKER_PATH
	if (configured) return path.resolve(configured)
	const candidates = import.meta.dev
		? [path.resolve(".data/audio-worker.mjs")]
		: [path.join(path.dirname(path.resolve(process.argv[1] ?? "")), "audio-worker.mjs"), path.resolve(".output/server/audio-worker.mjs")]
	return candidates.find((candidate) => existsSync(candidate)) ?? null
}

function start() {
	const script = workerPath()
	if (!script || !existsSync(script)) return console.warn("Audio worker file not found; set NUXT_AUDIO_WORKER_PATH")
	const startedAt = Date.now()
	const process_ = fork(script, [], { execArgv: [], stdio: ["ignore", "inherit", "inherit", "ipc"] })
	child = process_
	const ended = (code: number | null, signal: string | null) => {
		if (child !== process_) return
		child = null
		if (code === 0) failures = 0
		else {
			// A worker that keeps dying is retried less and less often.
			failures++
			notBefore = startedAt + Math.min(MAX_BACKOFF_MS, 30_000 * 2 ** failures)
			console.error(`Audio worker ended with ${signal ?? `code ${code}`}`)
		}
	}
	process_.on("exit", ended)
	process_.on("error", (error) => {
		console.error("Audio worker could not be started", error)
		ended(1, null)
	})
}

/** Brings the jobs up to date and starts the worker if there is anything for it. */
export function superviseAudioWorker() {
	return (checking ??= (async () => {
		if (!audioWorkerEnabled() || child) return
		await syncAudioJobs()
		// A worker started by hand, or by another instance of the app, holds the lock.
		if (Date.now() >= notBefore && await hasClaimableJobs() && !(await getWorkerStatus()).running) start()
	})().finally(() => {
		checking = null
	}))
}

export function stopAudioWorker() {
	child?.kill("SIGTERM")
}

/** Call after adding, replacing or deleting tracks. Never delays or fails the request. */
export function audioTracksChanged() {
	invalidateAudioIndex()
	void (async () => {
		await syncAudioJobs()
		await superviseAudioWorker()
	})().catch((error) => console.error("Unable to update audio analysis jobs", error))
}
