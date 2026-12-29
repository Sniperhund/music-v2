import { AudioAnalysis } from "#server/models/audio-analysis"
import { AudioJob } from "#server/models/audio-job"
import { Track } from "#server/models/track"
import { User } from "#server/models/user"
import { defineAuthenticatedEventHandler, requireAuthenticatedUser } from "#server/utils/auth"
import { getWorkerStatus } from "#server/utils/audio/lock"
import { audioCounts, syncAudioJobs } from "#server/utils/audio/queue"
import { getAudioSettings } from "#server/utils/audio/settings"
import { audioWorkerEnabled } from "#server/utils/audio/supervisor"
import { readWorkerConfig } from "#server/utils/audio/worker-config"
import { AUDIO_DIMENSIONS, AUDIO_MODEL_REPO, AUDIO_MODEL_REVISION, AUDIO_MODEL_VERSION } from "#shared/utils/audio"

const LISTED_JOBS = 50

export default defineAuthenticatedEventHandler(async (event) => {
	await requireAuthenticatedUser(event, true, { allowBearer: true, skipOriginCheck: true })
	await syncAudioJobs()
	const [counts, worker, { settings, overrides, version }, problems, timing, storage, users] = await Promise.all([
		audioCounts(),
		getWorkerStatus(),
		getAudioSettings(),
		AudioJob.find({ model: AUDIO_MODEL_VERSION, $or: [{ status: { $in: ["failed", "running"] } }, { error: { $exists: true } }] })
			.sort({ status: 1, startedAt: -1 })
			.limit(LISTED_JOBS)
			.lean<any[]>(),
		AudioJob.aggregate([
			{ $match: { model: AUDIO_MODEL_VERSION, status: "done", durationMs: { $gt: 0 } } },
			{ $sort: { finishedAt: -1 } },
			{ $limit: 100 },
			{ $group: { _id: null, average: { $avg: "$durationMs" } } },
		]),
		AudioAnalysis.aggregate([{ $group: { _id: null, bytes: { $sum: { $bsonSize: "$$ROOT" } } } }]),
		User.find().select("name").lean<any[]>(),
	])
	const tracks = await Track.find({ _id: { $in: [...problems.map((job) => job.trackId), worker.currentTrackId].filter(Boolean) } })
		.select("name")
		.lean<any[]>()
	const trackNames = new Map(tracks.map((track) => [String(track._id), track.name as string]))
	const userNames = new Map(users.map((user) => [String(user._id), user.name as string]))
	const averageMs = (timing[0]?.average as number | undefined) ?? null
	const remaining = counts.jobs.pending + counts.jobs.running
	const config = readWorkerConfig()

	return {
		counts,
		enabled: audioWorkerEnabled(),
		worker: {
			running: worker.running,
			host: worker.host,
			pid: worker.pid,
			heartbeatAt: worker.heartbeatAt,
			processed: worker.processed,
			failed: worker.failed,
			rssMB: worker.running ? worker.rssMB : undefined,
			currentTrack: worker.currentTrackId ? trackNames.get(String(worker.currentTrackId)) : undefined,
		},
		averageSeconds: averageMs === null ? null : averageMs / 1000,
		remainingMinutes: averageMs === null || !remaining ? null : (remaining * averageMs) / config.concurrency / 60_000,
		storageBytes: (storage[0]?.bytes as number | undefined) ?? 0,
		jobs: problems.map((job) => ({
			trackId: String(job.trackId),
			name: trackNames.get(String(job.trackId)) ?? "Deleted track",
			status: job.status as string,
			attempts: job.attempts as number,
			error: (job.error as string | undefined) ?? "",
		})),
		model: {
			repo: AUDIO_MODEL_REPO,
			revision: AUDIO_MODEL_REVISION,
			version: AUDIO_MODEL_VERSION,
			dimensions: AUDIO_DIMENSIONS,
			threads: config.threads,
			concurrency: config.concurrency,
			idleSeconds: config.idleMs / 1000,
		},
		settings,
		settingsVersion: version,
		overrides: overrides.map((entry) => ({ ...entry, name: userNames.get(entry.userId) ?? "Deleted user" })),
		users: users.map((user) => ({ id: String(user._id), name: user.name as string })),
	}
})
