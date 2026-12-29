// The real worker process with the real model, on generated tones.
import assert from "node:assert/strict"
import { spawn, spawnSync } from "node:child_process"
import { mkdtempSync, readFileSync, rmSync } from "node:fs"
import { createServer } from "node:http"
import os from "node:os"
import path from "node:path"
import { after, before, test } from "node:test"
import mongoose from "mongoose"
import { AudioAnalysis } from "#server/models/audio-analysis"
import { AudioJob } from "#server/models/audio-job"
import { AudioWorker } from "#server/models/audio-worker"
import { Track } from "#server/models/track"
import { dropDatabase, freshDatabase, skip as noDatabase } from "./helpers"

const modelDir = process.env.TEST_AUDIO_MODEL_DIR
const skip = noDatabase || (modelDir ? false : "set TEST_AUDIO_MODEL_DIR to run")

const id = () => new mongoose.Types.ObjectId()
const files = new Map<string, Buffer>()
let directory = ""
let server: ReturnType<typeof createServer>
let database = ""
let media = ""

const tone = (name: string, frequency: number, seconds: number) => {
	const target = path.join(directory, `${name}.m4a`)
	assert.equal(spawnSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", `sine=frequency=${frequency}:duration=${seconds}`, "-c:a", "aac", target]).status, 0)
	files.set(`/tracks/${name}/high.m4a`, readFileSync(target))
	return `tracks/${name}`
}
const addTrack = (fileDir: string) => Track.create({ name: fileDir, album: id(), artists: [id()], fileDir, durationInSeconds: 20 })

const worker = (flags = ["--backfill"]) => spawn(process.execPath, [process.env.TEST_WORKER!, ...flags], {
	env: { PATH: process.env.PATH, NUXT_MONGODB_URI: database, NUXT_PUBLIC_MEDIA_BASE_URL: media, NUXT_AUDIO_MODEL_DIR: modelDir!, NUXT_AUDIO_THREADS: "2" },
	stdio: ["ignore", "pipe", "pipe"],
})
const finished = (child: ReturnType<typeof worker>) => new Promise<{ code: number | null; output: string }>((resolve) => {
	let output = ""
	child.stdout!.on("data", (chunk) => (output += chunk))
	child.stderr!.on("data", (chunk) => (output += chunk))
	child.on("exit", (code) => resolve({ code, output }))
})
const until = async (check: () => Promise<unknown>, what: string) => {
	for (let i = 0; i < 600; i++) {
		if (await check()) return
		await new Promise((resolve) => setTimeout(resolve, 100))
	}
	assert.fail(`Timed out waiting for ${what}`)
}

before(async () => {
	if (skip) return
	await freshDatabase()
	database = `${process.env.TEST_MONGODB_URI}/${mongoose.connection.name}`
	directory = mkdtempSync(path.join(os.tmpdir(), "music-v2-test-audio-"))
	server = createServer((request, response) => {
		const body = files.get(request.url ?? "")
		response.statusCode = body ? 200 : 404
		response.end(body)
	})
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
	media = `http://127.0.0.1:${(server.address() as { port: number }).port}`
})
after(async () => {
	if (skip) return
	server.close()
	rmSync(directory, { recursive: true, force: true })
	await dropDatabase()
})

test("new tracks are analysed, a broken one fails alone, replaced audio is redone", { skip, timeout: 300_000 }, async () => {
	const good = await addTrack(tone("low", 220, 23))
	await addTrack(tone("high", 1760, 4))
	const broken = await addTrack("tracks/missing")
	let result = await finished(worker())
	assert.equal(result.code, 0, result.output)
	assert.equal(await AudioAnalysis.countDocuments(), 2, result.output)
	const stored = await AudioAnalysis.findOne({ trackId: good._id }).lean<any>()
	assert.equal(stored.windows, 2)
	assert.equal(stored.embedding.length(), 2048)
	const failing = await AudioJob.findOne({ trackId: broken._id }).lean<any>()
	assert.equal(failing.status, "pending")
	assert.equal(failing.attempts, 1)
	assert.match(failing.error, /404/)

	const fileDir = tone("replaced", 440, 12)
	await Track.updateOne({ _id: good._id }, { fileDir })
	result = await finished(worker())
	assert.equal(result.code, 0, result.output)
	assert.equal((await AudioAnalysis.findOne({ trackId: good._id }).lean<any>()).fileDir, fileDir)
})

test("a second worker stands down, a killed one is recovered from, and stopping is clean", { skip, timeout: 300_000 }, async () => {
	await Promise.all([Track.deleteMany({}), AudioJob.deleteMany({}), AudioAnalysis.deleteMany({}), AudioWorker.deleteMany({})])
	const fileDir = tone("long", 330, 900)
	const track = await addTrack(fileDir)
	const running = () => AudioJob.exists({ trackId: track._id, status: "running" })

	const first = worker()
	const firstDone = finished(first)
	await until(running, "the first worker to start")
	const second = await finished(worker())
	assert.equal(second.code, 0)
	assert.match(second.output, /Another worker is running/)

	first.kill("SIGKILL")
	await firstDone
	assert.ok(await running(), "left as it was")
	// What would expire by itself after a while.
	await AudioJob.updateOne({ trackId: track._id }, { leaseExpiresAt: new Date(0) })
	await AudioWorker.updateOne({}, { expiresAt: new Date(0) })

	const third = worker()
	const thirdDone = finished(third)
	await until(async () => await running() && (await AudioJob.findOne({ trackId: track._id }).lean<any>()).attempts === 2, "the job to be taken over")
	third.kill("SIGTERM")
	const stopped = await thirdDone
	assert.equal(stopped.code, 0, stopped.output)
	const job = await AudioJob.findOne({ trackId: track._id }).lean<any>()
	assert.equal(job.status, "pending")
	assert.equal(job.attempts, 1, "stopping does not count as a failure")
	assert.equal((await AudioWorker.findOne().lean<any>()).owner, undefined)

	const last = await finished(worker())
	assert.equal(last.code, 0, last.output)
	assert.equal(await AudioAnalysis.countDocuments(), 1)
})
