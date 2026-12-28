import mongoose from "mongoose"
import { Recommendation } from "#server/models/recommendation"

// Stored on each recommendation, so outcomes can be compared between versions of the scoring.
export const STATION_ENGINE = "station-v1"
// A "Not for me" this long after a pick is no longer a reaction to it.
const REJECTION_WINDOW_MS = 24 * 60 * 60 * 1000

/** Adds an outcome to a user's recommendation. Failing to must not fail the request. */
export async function updateRecommendation(
	userId: unknown,
	recommendationId: unknown,
	update: Record<string, unknown>,
	filter: Record<string, unknown> = {},
) {
	if (typeof recommendationId !== "string" || !mongoose.isValidObjectId(recommendationId)) return
	try {
		await Recommendation.updateOne({ ...filter, _id: recommendationId, userId }, update)
	} catch (error) {
		console.error("Could not update recommendation", error)
	}
}

export async function rejectRecommendation(userId: unknown, trackId: string) {
	try {
		await Recommendation.findOneAndUpdate(
			{ userId, trackId, selectedAt: { $gt: new Date(Date.now() - REJECTION_WINDOW_MS) } },
			{ $set: { rejectedAt: new Date() } },
			{ sort: { selectedAt: -1 } },
		)
	} catch (error) {
		console.error("Could not record rejected recommendation", error)
	}
}
