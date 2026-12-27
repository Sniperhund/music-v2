import { getQuery } from "h3"
import { User } from "#server/models/user"
import { defineAuthenticatedEventHandler, requireAuthenticatedUser } from "#server/utils/auth"
import { parseMongoId, validationResponse } from "#server/utils/api-validation"
import { recordActivity } from "#server/utils/activity"

export default defineAuthenticatedEventHandler(async (event) => {
	const user = await requireAuthenticatedUser(event)
	const parsedId = parseMongoId(getQuery(event).id)
	if ("error" in parsedId) return validationResponse(event, parsedId.error)

	const result = await User.updateOne({ _id: user._id }, { $addToSet: { likedTracks: parsedId.value } })
	if (result.modifiedCount) await recordActivity(user._id, [{ type: "like", trackId: parsedId.value }])

	// Marking a track one way takes back the other.
	const other = await User.updateOne({ _id: user._id }, { $pull: { dislikedTracks: parsedId.value } })
	if (other.modifiedCount) await recordActivity(user._id, [{ type: "undislike", trackId: parsedId.value }])
	return {}
})
