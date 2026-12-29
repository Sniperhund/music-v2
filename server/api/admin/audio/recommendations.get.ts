import { getQuery } from "h3"
import mongoose from "mongoose"
import { Recommendation } from "#server/models/recommendation"
import { Track } from "#server/models/track"
import { parseMongoId, validationResponse } from "#server/utils/api-validation"
import { defineAuthenticatedEventHandler, requireAuthenticatedUser } from "#server/utils/auth"

const LIMIT = 50

export default defineAuthenticatedEventHandler(async (event) => {
	await requireAuthenticatedUser(event, true, { allowBearer: true, skipOriginCheck: true })
	const parsed = parseMongoId(getQuery(event).userId)
	if ("error" in parsed) return validationResponse(event, parsed.error)
	const userId = new mongoose.Types.ObjectId(String(parsed.value))
	const picks = await Recommendation.find({ userId }).sort({ selectedAt: -1 }).limit(LIMIT).lean<any[]>()
	const ids = picks.flatMap((pick) => [
		pick.trackId,
		...(pick.context?.audio?.references ?? []).map((reference: any) => reference.trackId),
		pick.context?.audio?.negative?.trackId,
		pick.context?.audio?.repetition?.trackId,
	]).filter(Boolean)
	const tracks = await Track.find({ _id: { $in: ids } }).select("name").lean<any[]>()

	// Outcomes by arm, over every recorded pick of this account.
	const outcomes = await Recommendation.aggregate([
		{ $match: { userId, context: { $exists: true } } },
		{ $group: {
			_id: { arm: "$context.experiment.arm", mode: "$context.experiment.mode", slot: "$context.slot" },
			selected: { $sum: 1 },
			started: { $sum: { $cond: [{ $gt: ["$startedAt", null] }, 1, 0] } },
			completed: { $sum: { $cond: [{ $eq: ["$completed", true] }, 1, 0] } },
			skipped: { $sum: { $cond: [{ $gt: ["$skippedAt", null] }, 1, 0] } },
			rejected: { $sum: { $cond: [{ $gt: ["$rejectedAt", null] }, 1, 0] } },
		} },
	])

	return {
		picks: picks.map((pick) => ({ ...pick, _id: String(pick._id), userId: undefined, trackId: String(pick.trackId) })),
		names: Object.fromEntries(tracks.map((track) => [String(track._id), track.name as string])),
		outcomes: outcomes.map((group) => ({ ...group._id, ...group, _id: undefined })),
	}
})
