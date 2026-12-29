// Persistent analysis jobs. Shared by the app and the worker, so no Nitro auto-imports here.
import { AudioAnalysis } from "#server/models/audio-analysis"
import { AudioJob } from "#server/models/audio-job"
import { Track } from "#server/models/track"
import { AUDIO_MODEL_VERSION } from "#shared/utils/audio"

export const MAX_ATTEMPTS = 3
export const LEASE_MS = 5 * 60_000
const RETRY_BASE_MS = 60_000
const PRIORITY = { backfill: 0, retry: 5, changed: 10 }
const NEW_TRACK_MS = 24 * 60 * 60_000

const model = AUDIO_MODEL_VERSION

const pendingFields = (fileDir: string, priority: number, now: Date) => ({
	$set: { fileDir, priority, status: "pending", attempts: 0, availableAt: now },
	$unset: { leaseOwner: 1, leaseExpiresAt: 1, error: 1, finishedAt: 1 },
})

/**
 * Makes the jobs and results match the tracks: a job for each new or replaced file, nothing for
 * deleted tracks, and no result for audio a track no longer has.
 */
export async function syncAudioJobs(now = new Date()) {
	const [tracks, jobs, analyses] = await Promise.all([
		Track.find().select("fileDir").lean<any[]>(),
		AudioJob.find().select("trackId model fileDir status").lean<any[]>(),
		AudioAnalysis.find().select("trackId model fileDir").lean<any[]>(),
	])
	const fileDirs = new Map(tracks.map((track) => [String(track._id), track.fileDir as string]))
	const current = new Set(analyses.filter((entry) => entry.model === model).map((entry) => `${entry.trackId}:${entry.fileDir}`))

	const obsolete = analyses.filter((entry) => fileDirs.get(String(entry.trackId)) !== entry.fileDir)
	// A result of an older model version goes once the current one exists.
	const superseded = analyses.filter((entry) => entry.model !== model && current.has(`${entry.trackId}:${fileDirs.get(String(entry.trackId))}`))
	const stale = [...obsolete, ...superseded].map((entry) => entry._id)
	if (stale.length) await AudioAnalysis.deleteMany({ _id: { $in: stale } })

	const gone = jobs.filter((job) => !fileDirs.has(String(job.trackId)) || job.model !== model).map((job) => job._id)
	if (gone.length) await AudioJob.deleteMany({ _id: { $in: gone } })

	const jobsByTrack = new Map(jobs.filter((job) => job.model === model).map((job) => [String(job.trackId), job]))
	const operations: any[] = []
	for (const track of tracks) {
		const id = String(track._id)
		const job = jobsByTrack.get(id)
		const done = current.has(`${id}:${track.fileDir}`)
		if (!job) {
			const isNew = now.getTime() - track._id.getTimestamp().getTime() < NEW_TRACK_MS
			operations.push({ updateOne: {
				filter: { trackId: track._id, model },
				update: { $setOnInsert: done
					? { fileDir: track.fileDir, status: "done", priority: 0, attempts: 0, availableAt: now }
					: { fileDir: track.fileDir, status: "pending", priority: isNew ? PRIORITY.changed : PRIORITY.backfill, attempts: 0, availableAt: now } },
				upsert: true,
			} })
		} else if (job.fileDir !== track.fileDir) {
			operations.push({ updateOne: { filter: { _id: job._id, fileDir: job.fileDir }, update: pendingFields(track.fileDir, PRIORITY.changed, now) } })
		} else if (job.status === "done" && !done) {
			// The result is missing or was made from other audio.
			operations.push({ updateOne: { filter: { _id: job._id, status: "done" }, update: pendingFields(track.fileDir, PRIORITY.backfill, now) } })
		}
	}
	// Another process syncing at the same moment can only cause duplicate-key errors, which are harmless.
	if (operations.length) {
		await AudioJob.bulkWrite(operations, { ordered: false }).catch((error: { code?: number }) => {
			if (error.code !== 11000) throw error
		})
	}
	return { changed: operations.length, removed: stale.length + gone.length }
}

const claimable = (now: Date) => ({
	model,
	$or: [
		{ status: "pending", availableAt: { $lte: now } },
		// Its worker stopped renewing the lease, so it is gone.
		{ status: "running", leaseExpiresAt: { $lte: now } },
	],
})

export const hasClaimableJobs = async (now = new Date()) => Boolean(await AudioJob.exists(claimable(now)))

export async function claimJob(owner: string, now = new Date()) {
	for (;;) {
		const job = await AudioJob.findOneAndUpdate(
			claimable(now),
			{ $set: { status: "running", leaseOwner: owner, leaseExpiresAt: new Date(now.getTime() + LEASE_MS), startedAt: now }, $inc: { attempts: 1 } },
			{ sort: { priority: -1, availableAt: 1 }, returnDocument: "after" },
		).lean<any>()
		if (!job || job.attempts <= MAX_ATTEMPTS) return job
		// It kept taking the worker down with it.
		await AudioJob.updateOne({ _id: job._id, leaseOwner: owner }, { $set: { status: "failed", error: "Gave up after the worker stopped repeatedly on this track", finishedAt: now } })
	}
}

const ownJob = (job: any, owner: string) => ({ _id: job._id, leaseOwner: owner, fileDir: job.fileDir, status: "running" })

export async function renewLease(job: any, owner: string) {
	const result = await AudioJob.updateOne(ownJob(job, owner), { $set: { leaseExpiresAt: new Date(Date.now() + LEASE_MS) } })
	return result.matchedCount === 1
}

/** Stores a result, unless the job or the track's audio changed while it was being made. */
export async function completeJob(job: any, owner: string, result: { embedding: Buffer; windows: number }) {
	if (!(await AudioJob.exists(ownJob(job, owner)))) return false
	if (!(await Track.exists({ _id: job.trackId, fileDir: job.fileDir }))) return false
	const now = new Date()
	await AudioAnalysis.updateOne(
		{ trackId: job.trackId, model: job.model },
		{ $set: { ...result, fileDir: job.fileDir, analyzedAt: now } },
		{ upsert: true },
	)
	const done = await AudioJob.updateOne(ownJob(job, owner), {
		$set: { status: "done", finishedAt: now, durationMs: now.getTime() - job.startedAt.getTime() },
		$unset: { leaseOwner: 1, leaseExpiresAt: 1, error: 1 },
	})
	return done.matchedCount === 1
}

export async function failJob(job: any, owner: string, error: unknown) {
	const message = (error instanceof Error ? error.message : String(error)).slice(0, 1000)
	const final = job.attempts >= MAX_ATTEMPTS
	await AudioJob.updateOne(ownJob(job, owner), {
		$set: {
			status: final ? "failed" : "pending",
			error: message,
			availableAt: new Date(Date.now() + RETRY_BASE_MS * 4 ** (job.attempts - 1)),
			...(final ? { finishedAt: new Date() } : {}),
		},
		$unset: { leaseOwner: 1, leaseExpiresAt: 1 },
	})
}

/** Hands an unfinished job back without counting the attempt, when the worker is stopping. */
export async function releaseJob(job: any, owner: string) {
	await AudioJob.updateOne(ownJob(job, owner), {
		$set: { status: "pending", availableAt: new Date() },
		$unset: { leaseOwner: 1, leaseExpiresAt: 1 },
		$inc: { attempts: -1 },
	})
}

export async function retryFailedJobs() {
	const result = await AudioJob.updateMany(
		{ model, status: "failed" },
		{ $set: { status: "pending", attempts: 0, priority: PRIORITY.retry, availableAt: new Date() }, $unset: { error: 1, finishedAt: 1 } },
	)
	return result.modifiedCount
}

/** Analyses again, keeping the old result in use until the new one replaces it. */
export async function reanalyzeTracks(trackIds?: unknown[]) {
	await syncAudioJobs()
	const result = await AudioJob.updateMany(
		{ model, status: { $ne: "running" }, ...(trackIds ? { trackId: { $in: trackIds } } : {}) },
		{ $set: { status: "pending", attempts: 0, priority: trackIds ? PRIORITY.changed : PRIORITY.backfill, availableAt: new Date() }, $unset: { error: 1, finishedAt: 1 } },
	)
	return result.modifiedCount
}

export async function audioCounts() {
	const [tracks, fileDirs, analyses, groups] = await Promise.all([
		Track.countDocuments(),
		Track.find().select("fileDir").lean<any[]>(),
		AudioAnalysis.find({ model }).select("trackId fileDir").lean<any[]>(),
		AudioJob.aggregate([{ $match: { model } }, { $group: { _id: "$status", count: { $sum: 1 } } }]),
	])
	const current = new Set(fileDirs.map((track) => `${track._id}:${track.fileDir}`))
	const jobs = { pending: 0, running: 0, done: 0, failed: 0 }
	for (const group of groups) jobs[group._id as keyof typeof jobs] = group.count
	return { tracks, analysed: analyses.filter((entry) => current.has(`${entry.trackId}:${entry.fileDir}`)).length, jobs }
}
