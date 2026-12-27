import { getQuery, setResponseStatus } from "h3"
import { User } from "#server/models/user"
import {
	defineAuthenticatedEventHandler,
	requireAuthenticatedUser,
} from "#server/utils/auth"
import { parseMongoIds, validationResponse } from "#server/utils/api-validation"
import { recordActivity } from "#server/utils/activity"

export default defineAuthenticatedEventHandler(async (event) => {
	const authenticatedUser = await requireAuthenticatedUser(event)
	const parsedIds = parseMongoIds(getQuery(event).ids ?? getQuery(event).id)
	if ("error" in parsedIds) return validationResponse(event, parsedIds.error)

	const user = await User.findById(authenticatedUser._id)
	if (!user) {
		setResponseStatus(event, 404)
		return { message: "User not found" }
	}

	const removedIds = (user.savedTracks as { toString(): string }[])
		.map(String)
		.filter((id) => parsedIds.value.includes(id))
	user.savedTracks = user.savedTracks.filter(
		(savedTrack: { toString(): string }) =>
			!parsedIds.value.includes(savedTrack.toString()),
	)
	await user.save()
	await recordActivity(user._id, removedIds.map((trackId) => ({ type: "unsave", trackId })))
	return {}
})
