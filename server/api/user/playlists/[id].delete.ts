import { getRouterParam, setResponseStatus } from "h3"
import { Playlist } from "#server/models/playlist"
import { defineAuthenticatedEventHandler, requireAuthenticatedUser } from "#server/utils/auth"
import { parseMongoId, validationResponse } from "#server/utils/api-validation"
import { recordActivity } from "#server/utils/activity"

export default defineAuthenticatedEventHandler(async (event) => {
	const user = await requireAuthenticatedUser(event)
	const parsedId = parseMongoId(getRouterParam(event, "id"))
	if ("error" in parsedId) return validationResponse(event, parsedId.error)
	const playlist = await Playlist.findOneAndDelete({ _id: parsedId.value, owner: user._id })
	if (!playlist) {
		setResponseStatus(event, 404)
		return { message: "Playlist not found" }
	}
	await recordActivity(user._id, (playlist.tracks as unknown[]).map((trackId) => ({ type: "playlist-remove", trackId, playlistId: playlist._id })))
	return {}
})
