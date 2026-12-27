import { User } from "#server/models/user"
import { defineAuthenticatedEventHandler, requireAuthenticatedUser } from "#server/utils/auth"

export default defineAuthenticatedEventHandler(async (event) => {
	const authenticatedUser = await requireAuthenticatedUser(event)
	const user = await User.findById(authenticatedUser._id)
		.select("likedTracks")
		.lean<{ likedTracks?: unknown[] }>()
	return (user?.likedTracks ?? []).map(String)
})
