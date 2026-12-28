import { User } from "#server/models/user"
import { defineAuthenticatedEventHandler, requireAuthenticatedUser } from "#server/utils/auth"
import { deleteUserData } from "#server/utils/user-data"

/** Deletes everything stored about the current user. The account and its sign-ins stay. */
export default defineAuthenticatedEventHandler(async (event) => {
	const { _id: userId } = await requireAuthenticatedUser(event)
	await Promise.all([
		deleteUserData(userId),
		User.updateOne(
			{ _id: userId },
			{ $set: { savedTracks: [], recentlyPlayedAlbums: [], likedTracks: [], dislikedTracks: [], settings: {} } },
		),
	])
	return {}
})
