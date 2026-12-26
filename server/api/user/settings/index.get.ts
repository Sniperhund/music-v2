import { DEFAULT_USER_SETTINGS } from "#shared/utils/settings"
import { User } from "#server/models/user"
import { defineAuthenticatedEventHandler, requireAuthenticatedUser } from "#server/utils/auth"

export default defineAuthenticatedEventHandler(async (event) => {
	const authenticatedUser = await requireAuthenticatedUser(event)
	const user = await User.findById(authenticatedUser._id).select("settings").lean()
	return { ...DEFAULT_USER_SETTINGS, ...user?.settings }
})
