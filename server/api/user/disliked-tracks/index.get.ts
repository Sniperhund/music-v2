import { User } from "#server/models/user"
import { defineAuthenticatedEventHandler, requireAuthenticatedUser } from "#server/utils/auth"

export default defineAuthenticatedEventHandler(async (event) => {
	const authenticatedUser = await requireAuthenticatedUser(event)
	const user = await User.findById(authenticatedUser._id)
		.select("dislikedTracks")
		.lean<{ dislikedTracks?: unknown[] }>()
	return (user?.dislikedTracks ?? []).map(String)
})
