// The analysis worker: its own Node process, so inference never blocks the app.
// Run by the app, or by hand: node audio-worker.mjs [--backfill | --status | --retry-failed | --reanalyze]
import { mkdir, rm, writeFile } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { randomUUID } from "node:crypto"
import { GetObjectCommand, S3Client } from "@aws-sdk/client-s3"
import mongoose from "mongoose"
import { decodeAudio, ensureModel, loadModel } from "#server/audio/model"
import { packVector } from "#server/audio/vectors"
import { AudioAnalysis } from "#server/models/audio-analysis"
import { AudioJob } from "#server/models/audio-job"
import { AudioWorker } from "#server/models/audio-worker"
import { readWorkerConfig } from "#server/utils/audio/worker-config"
import { acquireWorkerLock, getWorkerStatus, heartbeat, releaseWorkerLock } from "#server/utils/audio/lock"
import { audioCounts, claimJob, completeJob, failJob, reanalyzeTracks, releaseJob, renewLease, retryFailedJobs, syncAudioJobs } from "#server/utils/audio/queue"

const POLL_MS = 5000
const SYNC_MS = 60_000
const HEARTBEAT_MS = 10_000
const STOP_TIMEOUT_MS = 20_000

const config = readWorkerConfig()
const flags = new Set(process.argv.slice(2))
const log = (message: string) => console.log(`[audio-worker] ${message}`)
const owner = randomUUID()
const temporary = path.join(os.tmpdir(), "music-v2-analysis")

let stopping = false
let holdsLock = false
let wake: (() => void) | undefined
const stopSignal = new AbortController()
class Stopped extends Error {}

const sleep = (ms: number) => new Promise<void>((resolve) => {
	const timer = setTimeout(resolve, ms)
	wake = () => (clearTimeout(timer), resolve())
})

function stop(reason: string) {
	if (stopping) return
	stopping = true
	log(`Stopping: ${reason}`)
	stopSignal.abort()
	wake?.()
	setTimeout(() => process.exit(1), STOP_TIMEOUT_MS).unref()
}

async function fetchAudio(fileDir: string, target: string) {
	const key = `${fileDir}/high.m4a`
	const { s3 } = config
	if (s3) {
		const client = new S3Client({ endpoint: s3.endpoint, region: s3.region, forcePathStyle: true, credentials: s3.credentials })
		try {
			const object = await client.send(new GetObjectCommand({ Bucket: s3.bucket, Key: key }), { abortSignal: stopSignal.signal })
			await writeFile(target, await object.Body!.transformToByteArray())
		} finally {
			client.destroy()
		}
		return
	}
	if (!config.mediaBaseUrl) throw new Error("Configure S3 credentials or NUXT_PUBLIC_MEDIA_BASE_URL")
	const response = await fetch(`${config.mediaBaseUrl.replace(/\/$/, "")}/${key}`, { signal: stopSignal.signal })
	if (!response.ok) throw new Error(`Unable to fetch audio: HTTP ${response.status}`)
	await writeFile(target, new Uint8Array(await response.arrayBuffer()))
}

let model: ReturnType<typeof loadModel> | undefined
const getModel = () => (model ??= (async () => {
	await ensureModel(config.modelDir, log)
	const started = Date.now()
	const loaded = await loadModel(config.modelDir, config.threads)
	log(`Model loaded in ${Date.now() - started} ms, ${config.threads} thread(s)`)
	return loaded
})().catch((error) => {
	model = undefined
	throw error
}))

let processed = 0
let failed = 0
let current: unknown

async function beat() {
	const held = await heartbeat(owner, { processed, failed, currentTrackId: current ?? null, rssMB: Math.round(process.memoryUsage.rss() / 2 ** 20) })
	if (!held) stop("another worker holds the lock")
}

async function run(job: any) {
	current = job.trackId
	const file = path.join(temporary, `${job._id}.m4a`)
	let lastBeat = 0
	try {
		// Loaded before the download, so a model problem is reported once and not per track.
		const loaded = await getModel()
		await fetchAudio(job.fileDir, file)
		const signal = await decodeAudio(file, stopSignal.signal)
		if (!signal.length) throw new Error("The file has no audio")
		const { vector, windows } = await loaded.embed(signal, async () => {
			if (Date.now() - lastBeat < HEARTBEAT_MS) return new Promise<void>((resolve) => setImmediate(resolve))
			lastBeat = Date.now()
			await beat()
			await renewLease(job, owner)
			if (stopping) throw new Stopped()
		})
		if (await completeJob(job, owner, { embedding: packVector(vector), windows })) processed++
		else log(`Discarded an outdated result for track ${job.trackId}`)
	} catch (error) {
		if (stopping) return releaseJob(job, owner)
		failed++
		log(`Track ${job.trackId} failed (attempt ${job.attempts}): ${error instanceof Error ? error.message : error}`)
		await failJob(job, owner, error)
	} finally {
		current = undefined
		await rm(file, { force: true })
	}
}

async function work() {
	await rm(temporary, { recursive: true, force: true })
	await mkdir(temporary, { recursive: true })
	let synced = 0
	let idleSince = Date.now()
	const running = new Set<Promise<void>>()
	while (!stopping) {
		if (Date.now() - synced >= SYNC_MS) {
			await syncAudioJobs()
			synced = Date.now()
		}
		while (!stopping && running.size < config.concurrency) {
			const job = await claimJob(owner)
			if (!job) break
			const task: Promise<void> = run(job).catch((error) => log(String(error))).finally(() => {
				running.delete(task)
				wake?.()
			})
			running.add(task)
		}
		await beat()
		if (running.size) idleSince = Date.now()
		else if (flags.has("--backfill") || Date.now() - idleSince >= config.idleMs) break
		await sleep(POLL_MS)
	}
	await Promise.all(running)
}

async function main() {
	if (!config.mongodbUri) throw new Error("Configure NUXT_MONGODB_URI")
	await mongoose.connect(config.mongodbUri)
	await Promise.all([AudioJob.init(), AudioAnalysis.init(), AudioWorker.init()])

	if (flags.has("--status")) {
		console.log(JSON.stringify({ ...(await audioCounts()), worker: await getWorkerStatus() }, null, 2))
		return
	}
	if (flags.has("--retry-failed")) log(`Queued ${await retryFailedJobs()} failed track(s) again`)
	if (flags.has("--reanalyze")) log(`Queued ${await reanalyzeTracks()} track(s) again`)

	holdsLock = await acquireWorkerLock(owner, { host: os.hostname(), pid: process.pid })
	if (!holdsLock) return log("Another worker is running, so this one is not needed")
	await work()
	log(`Finished: ${processed} analysed, ${failed} failed`)
}

// Set before any thread is made, so inference and ffmpeg inherit it.
try {
	os.setPriority(os.constants.priority.PRIORITY_LOW)
} catch {
	log("Unable to lower the process priority")
}
process.on("SIGTERM", () => stop("asked to terminate"))
process.on("SIGINT", () => stop("interrupted"))
// Started by the app over IPC: do not outlive it.
if (process.send) process.on("disconnect", () => stop("the app stopped"))

try {
	await main()
} catch (error) {
	console.error("[audio-worker]", error)
	process.exitCode = 1
} finally {
	if (holdsLock) await releaseWorkerLock(owner).catch(() => {})
	await mongoose.disconnect()
	// The IPC channel would otherwise keep the process alive.
	if (process.connected) process.disconnect()
}
