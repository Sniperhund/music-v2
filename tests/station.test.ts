import assert from "node:assert/strict"
import { after, before, test } from "node:test"
import mongoose from "mongoose"
import { packVector } from "#server/audio/vectors"
import { Album } from "#server/models/album"
import { AudioAnalysis } from "#server/models/audio-analysis"
import { PlaybackEvent } from "#server/models/playback-event"
import { Track } from "#server/models/track"
import { User } from "#server/models/user"
import { UserActivity } from "#server/models/user-activity"
import { invalidateAudioIndex } from "#server/utils/audio/index-cache"
import { setAccountOverride, updateAudioSettings } from "#server/utils/audio/settings"
import { pickStationTracks } from "#server/utils/station"
import { invalidateStationCatalogue } from "#server/utils/station-catalogue"
import { AUDIO_DIMENSIONS, AUDIO_MODEL_VERSION } from "#shared/utils/audio"
import { dropDatabase, freshDatabase, skip } from "./helpers"
import { pickStationTrackIds as pickBefore } from "./fixtures/station-v1"

const id = () => new mongoose.Types.ObjectId()
let seed = 1
const seeded = (from: number) => {
	seed = from
	Math.random = () => (seed = (seed * 48271) % 2147483647) / 2147483647
	// The first values of nearby seeds are nearly alike.
	for (let i = 0; i < 8; i++) Math.random()
}
const userId = id()
const trackIds: string[] = []

before(async () => {
	if (skip) return
	await freshDatabase()
	const genres = [id(), id(), id()]
	const artists = Array.from({ length: 30 }, id)
	const albums = await Album.insertMany(artists.map((artist, i) => ({ name: `A${i}`, artists: [artist], genre: genres[i % 3], file: "x" })), { ordered: false, lean: true, rawResult: false }).catch(async () => {
		throw new Error("album fixtures do not match the model")
	})
	const tracks = await Track.insertMany(Array.from({ length: 150 }, (_, i) => ({
		name: `T${i}`, album: albums[i % 30]!._id, artists: [artists[i % 30]], fileDir: `tracks/${i}`, durationInSeconds: 200,
	})))
	trackIds.push(...tracks.map((track) => String(track._id)))
	await User.collection.insertOne({ _id: userId, likedTracks: tracks.slice(0, 5).map((t) => t._id), savedTracks: tracks.slice(5, 12).map((t) => t._id), dislikedTracks: [tracks[20]!._id] })
	const day = 86_400_000
	await PlaybackEvent.insertMany(tracks.slice(0, 40).map((track, i) => ({
		userId, sessionId: `s${i}`, trackId: track._id, startedAt: new Date(Date.now() - (2 + (i % 30)) * day), listenedSeconds: 190, completed: true,
	})))
	await UserActivity.insertMany([50, 50, 51].map((i, n) => ({ userId, sessionId: `k${n}`, type: "skip", trackId: tracks[i]!._id, at: new Date(Date.now() - 3 * day) })))
	// Songs of one genre sound alike.
	await AudioAnalysis.insertMany(tracks.map((track, i) => ({
		trackId: track._id, model: AUDIO_MODEL_VERSION, fileDir: track.fileDir, windows: 1, analyzedAt: new Date(),
		embedding: packVector(Float32Array.from({ length: AUDIO_DIMENSIONS }, (_, d) => (d % 3 === (i % 30) % 3 ? 1 : 0) + Math.sin(i * 977 + d * 31) * 0.4)),
	})))
	invalidateStationCatalogue()
	invalidateAudioIndex()
})
after(async () => { if (!skip) await dropDatabase() })

const picks = async (from: number, rounds: number, limit = 1) => {
	const result = []
	for (let i = 0; i < rounds; i++) {
		seeded(from + i)
		result.push(...await pickStationTracks(userId, trackIds.slice(100, 103), limit))
	}
	return result
}

test("off picks exactly what the station picked before audio", { skip }, async () => {
	await updateAudioSettings({ mode: "off" })
	for (let i = 0; i < 300; i++) {
		const limit = i % 5 === 0 ? 8 : 1
		seeded(1000 + i)
		const old = await pickBefore(userId, trackIds.slice(i % 90, (i % 90) + 4), limit)
		seeded(1000 + i)
		const now = await pickStationTracks(userId, trackIds.slice(i % 90, (i % 90) + 4), limit)
		assert.deepEqual(now.map((pick) => pick.id), old, `round ${i}`)
	}
})

test("on changes only untried and fallback chances, and says why", { skip }, async () => {
	await updateAudioSettings({ mode: "on" })
	const result = await picks(5000, 60, 8)
	const changed = result.filter((pick) => pick.context.audio.applied)
	assert.ok(changed.length > 0)
	for (const pick of result) {
		const { slot, audio, score, finalWeight, experiment } = pick.context
		assert.equal(experiment.arm, "audio")
		if (slot === "saved" || slot === "familiar") {
			assert.equal(audio.applied, false)
			assert.equal(finalWeight, score.baseWeight)
		} else assert.ok(Math.abs(finalWeight - score.baseWeight * audio.multiplier) < 1e-9)
		assert.ok(audio.multiplier >= 0.25 && audio.multiplier <= 2)
	}
	assert.ok(changed.some((pick) => pick.context.audio.references!.length > 0))
	assert.deepEqual([...new Set(result.map((pick) => pick.context.slot))].filter((slot) => !slot.startsWith("fill")).sort(), ["fallback", "familiar", "saved", "untried"])
})

test("compare splits picks between the arms, and an override wins", { skip }, async () => {
	await updateAudioSettings({ mode: "compare" })
	const arms = (await picks(9000, 120)).map((pick) => pick.context.experiment.arm)
	const audio = arms.filter((arm) => arm === "audio").length
	assert.ok(audio > 30 && audio < 90, `${audio} of ${arms.length}`)
	await setAccountOverride(userId, "off")
	const overridden = await picks(12_000, 5)
	assert.ok(overridden.every((pick) => pick.context.experiment.mode === "off" && pick.context.experiment.override && !pick.context.audio.applied))
	await setAccountOverride(userId, null)
})

test("without analysis the station still picks", { skip }, async () => {
	await updateAudioSettings({ mode: "on" })
	await AudioAnalysis.deleteMany({})
	invalidateAudioIndex()
	const result = await picks(15_000, 30)
	assert.equal(result.length, 30)
	assert.ok(result.every((pick) => !pick.context.audio.applied && pick.context.audio.fallback === "not-enough-analysed"))
})
