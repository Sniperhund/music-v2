import assert from "node:assert/strict"
import { after, before, beforeEach, test } from "node:test"
import mongoose from "mongoose"
import { packVector } from "#server/audio/vectors"
import { AudioAnalysis } from "#server/models/audio-analysis"
import { AudioJob } from "#server/models/audio-job"
import { Recommendation } from "#server/models/recommendation"
import { Track } from "#server/models/track"
import { getAudioIndex, invalidateAudioIndex } from "#server/utils/audio/index-cache"
import { acquireWorkerLock, getWorkerStatus, heartbeat, releaseWorkerLock } from "#server/utils/audio/lock"
import { claimJob, completeJob, failJob, LEASE_MS, MAX_ATTEMPTS, reanalyzeTracks, releaseJob, retryFailedJobs, syncAudioJobs } from "#server/utils/audio/queue"
import { getAudioSettings, setAccountOverride, updateAudioSettings } from "#server/utils/audio/settings"
import { deleteUserData } from "#server/utils/user-data"
import { AUDIO_DIMENSIONS, AUDIO_MODEL_VERSION } from "#shared/utils/audio"
import { dropDatabase, freshDatabase, skip } from "./helpers"

const id = () => new mongoose.Types.ObjectId()
const addTrack = (fileDir = `tracks/${id()}`) =>
	Track.create({ name: "Song", album: id(), artists: [id()], fileDir, durationInSeconds: 100 })
const vector = () => packVector(Float32Array.from({ length: AUDIO_DIMENSIONS }, () => Math.random() - 0.5))
const jobOf = (trackId: unknown) => AudioJob.findOne({ trackId }).lean<any>()
const finish = async (owner = "w") => {
	const job = await claimJob(owner)
	assert.ok(job)
	assert.equal(await completeJob(job, owner, { embedding: vector(), windows: 1 }), true)
	return job
}

before(async () => { if (!skip) await freshDatabase() })
after(async () => { if (!skip) await dropDatabase() })
beforeEach(async () => {
	if (skip) return
	await Promise.all(Object.values(mongoose.models).map((model) => model.deleteMany({})))
	invalidateAudioIndex()
})

test("each track gets one job, and a finished job one result", { skip }, async () => {
	const [first, second] = [await addTrack(), await addTrack()]
	await syncAudioJobs()
	await syncAudioJobs()
	assert.equal(await AudioJob.countDocuments({ status: "pending" }), 2)
	const [a, b] = await Promise.all([claimJob("one"), claimJob("two")])
	assert.notEqual(String(a.trackId), String(b.trackId))
	assert.equal(await claimJob("three"), null)
	assert.equal(await completeJob(a, "two", { embedding: vector(), windows: 1 }), false, "not its job")
	assert.equal(await completeJob(a, "one", { embedding: vector(), windows: 3 }), true)
	assert.equal(await AudioAnalysis.countDocuments(), 1)
	assert.ok([String(first._id), String(second._id)].includes(String(a.trackId)))
})

test("replaced audio is analysed again and an outdated job cannot store its result", { skip }, async () => {
	const track = await addTrack("tracks/old")
	await syncAudioJobs()
	const stale = await claimJob("w")
	await Track.updateOne({ _id: track._id }, { fileDir: "tracks/new" })
	assert.equal(await completeJob(stale, "w", { embedding: vector(), windows: 1 }), false, "file changed")
	await syncAudioJobs()
	const fresh = await claimJob("w")
	assert.equal(fresh.fileDir, "tracks/new")
	assert.equal(await completeJob(stale, "w", { embedding: vector(), windows: 1 }), false, "older job")
	await completeJob(fresh, "w", { embedding: vector(), windows: 1 })
	assert.equal((await AudioAnalysis.findOne().lean<any>()).fileDir, "tracks/new")

	await Track.updateOne({ _id: track._id }, { fileDir: "tracks/newer" })
	await syncAudioJobs()
	assert.equal(await AudioAnalysis.countDocuments(), 0, "the old result is removed")
	assert.equal((await jobOf(track._id)).status, "pending")
})

test("deleting a track removes its job and result", { skip }, async () => {
	const track = await addTrack()
	await syncAudioJobs()
	await finish()
	await Track.deleteOne({ _id: track._id })
	await syncAudioJobs()
	assert.equal(await AudioJob.countDocuments(), 0)
	assert.equal(await AudioAnalysis.countDocuments(), 0)
})

test("failures wait, retry a few times, then stay failed until asked", { skip }, async () => {
	const track = await addTrack()
	await syncAudioJobs()
	let now = new Date()
	for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
		const job = await claimJob("w", now)
		assert.equal(job.attempts, attempt)
		await failJob(job, "w", new Error("broken file"))
		assert.equal(await claimJob("w", new Date()), null, "not straight away")
		now = new Date(now.getTime() + 60 * 60_000)
	}
	const failed = await jobOf(track._id)
	assert.equal(failed.status, "failed")
	assert.equal(failed.error, "broken file")
	assert.equal(await claimJob("w", now), null)
	assert.equal(await retryFailedJobs(), 1)
	await finish()
})

test("a dead worker's job is taken over, but not for ever", { skip }, async () => {
	const track = await addTrack()
	await syncAudioJobs()
	let now = new Date()
	const first = await claimJob("dead", now)
	assert.equal(await claimJob("w", now), null, "still leased")
	now = new Date(now.getTime() + LEASE_MS + 1000)
	const second = await claimJob("w", now)
	assert.equal(String(second._id), String(first._id))
	assert.equal(await completeJob(first, "dead", { embedding: vector(), windows: 1 }), false)
	for (let i = 0; i < MAX_ATTEMPTS; i++) {
		now = new Date(now.getTime() + LEASE_MS + 1000)
		await claimJob("w", now)
	}
	assert.equal((await jobOf(track._id)).status, "failed")
})

test("a stopping worker hands its job back without using up an attempt", { skip }, async () => {
	const track = await addTrack()
	await syncAudioJobs()
	await releaseJob(await claimJob("w"), "w")
	const job = await jobOf(track._id)
	assert.equal(job.status, "pending")
	assert.equal(job.attempts, 0)
})

test("reanalysis keeps the old result until the new one", { skip }, async () => {
	const track = await addTrack()
	await syncAudioJobs()
	await finish()
	assert.equal(await reanalyzeTracks([track._id]), 1)
	assert.equal(await AudioAnalysis.countDocuments(), 1)
	await finish()
	assert.equal(await AudioAnalysis.countDocuments(), 1)
})

test("only one worker holds the lock, and a silent one loses it", { skip }, async () => {
	const info = { host: "h", pid: 1 }
	const results = await Promise.all(["a", "b", "c"].map((owner) => acquireWorkerLock(owner, info)))
	assert.equal(results.filter(Boolean).length, 1)
	const owner = ["a", "b", "c"][results.indexOf(true)]!
	assert.equal(await acquireWorkerLock("d", info), false)
	assert.equal(await heartbeat("d", {}), false)
	assert.equal((await getWorkerStatus()).running, true)
	await mongoose.connection.collection("audioworkers").updateOne({}, { $set: { expiresAt: new Date(0) } })
	assert.equal((await getWorkerStatus()).running, false)
	assert.equal(await acquireWorkerLock("d", info), true)
	assert.equal(await heartbeat(owner, {}), false, "the old owner learns it lost")
	await releaseWorkerLock("d")
	assert.equal(await acquireWorkerLock("e", info), true)
})

test("the index holds only current results and follows changes", { skip }, async () => {
	const tracks = [await addTrack(), await addTrack()]
	await syncAudioJobs()
	await finish()
	await finish()
	assert.equal((await getAudioIndex()).size, 2)
	await Track.updateOne({ _id: tracks[0]!._id }, { fileDir: "tracks/replaced" })
	await AudioAnalysis.create({ trackId: id(), model: "another-model", fileDir: "x", embedding: vector(), windows: 1, analyzedAt: new Date() })
	invalidateAudioIndex()
	const index = await getAudioIndex()
	assert.deepEqual(index.ids, [String(tracks[1]!._id)])
	assert.equal(index.similarity(String(tracks[0]!._id), String(tracks[1]!._id)), null)
	assert.equal(AUDIO_MODEL_VERSION.startsWith("clap-music-speech@"), true)
})

test("settings are limited, versioned, and overrides go with the account", { skip }, async () => {
	assert.equal((await getAudioSettings()).settings.mode, "compare")
	await updateAudioSettings({ mode: "on", influence: 99, maxReferences: 2.6, nonsense: 1, compareShare: "x" })
	const userId = id()
	await setAccountOverride(userId, "off")
	await setAccountOverride(userId, "on")
	let stored = await getAudioSettings()
	assert.equal(stored.settings.influence, 4)
	assert.equal(stored.settings.maxReferences, 3)
	assert.equal(stored.settings.compareShare, 0.5)
	assert.deepEqual(stored.overrides, [{ userId: String(userId), mode: "on" }])
	assert.equal(stored.version, 3)

	await Recommendation.create({ userId, trackId: id(), engine: "station-v1", selectedAt: new Date(), context: { slot: "untried" } })
	await deleteUserData(userId)
	stored = await getAudioSettings()
	assert.deepEqual(stored.overrides, [])
	assert.equal(await Recommendation.countDocuments(), 0)
})
