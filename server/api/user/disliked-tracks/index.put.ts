import { getQuery } from "h3"
import { User } from "#server/models/user"
import { defineAuthenticatedEventHandler, requireAuthenticatedUser } from "#server/utils/auth"
import { parseMongoId, validationResponse } from "#server/utils/api-validation"
import { recordActivity } from "#server/utils/activity"
import { rejectRecommendation } from "#server/utils/recommendations"

export default defineAuthenticatedEventHandler(async (event) => {
	const user = await requireAuthenticatedUser(event)
	const parsedId = parseMongoId(getQuery(event).id)
	if ("error" in parsedId) return validationResponse(event, parsedId.error)

	const result = await User.updateOne({ _id: user._id }, { $addToSet: { dislikedTracks: parsedId.value } })
	if (result.modifiedCount) {
		await recordActivity(user._id, [{ type: "dislike", trackId: parsedId.value }])
		await rejectRecommendation(user._id, String(parsedId.value))
	}

	// Marking a track one way takes back the other.
	const other = await User.updateOne({ _id: user._id }, { $pull: { likedTracks: parsedId.value } })
	if (other.modifiedCount) await recordActivity(user._id, [{ type: "unlike", trackId: parsedId.value }])
	return {}
})
