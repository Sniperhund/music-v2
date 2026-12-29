import { AudioWorker } from "#server/models/audio-worker"

const ID = "worker"
export const LOCK_MS = 90_000

/** Takes the single worker slot, unless another live worker holds it. */
export async function acquireWorkerLock(owner: string, info: { host: string; pid: number }) {
	const now = new Date()
	try {
		await AudioWorker.updateOne(
			{ _id: ID, $or: [{ owner: null }, { owner }, { expiresAt: { $lte: now } }] },
			{
				$set: { owner, ...info, expiresAt: new Date(now.getTime() + LOCK_MS), heartbeatAt: now, startedAt: now, processed: 0, failed: 0 },
				$unset: { currentTrackId: 1, lastError: 1 },
			},
			{ upsert: true },
		)
		return true
	} catch (error) {
		// The upsert collides with the held document.
		if ((error as { code?: number }).code === 11000) return false
		throw error
	}
}

export async function heartbeat(owner: string, status: Record<string, unknown>) {
	const now = new Date()
	const result = await AudioWorker.updateOne(
		{ _id: ID, owner },
		{ $set: { ...status, heartbeatAt: now, expiresAt: new Date(now.getTime() + LOCK_MS) } },
	)
	return result.matchedCount === 1
}

export async function releaseWorkerLock(owner: string) {
	await AudioWorker.updateOne({ _id: ID, owner }, { $unset: { owner: 1, expiresAt: 1, currentTrackId: 1 } })
}

export async function getWorkerStatus() {
	const worker = await AudioWorker.findById(ID).lean<any>()
	const running = Boolean(worker?.owner && worker.expiresAt > new Date())
	return worker ? { ...worker, owner: undefined, running } : { running: false }
}
