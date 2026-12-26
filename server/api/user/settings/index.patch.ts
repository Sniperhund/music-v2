import { readBody } from "h3"
import { DEFAULT_USER_SETTINGS } from "#shared/utils/settings"
import { User } from "#server/models/user"
import { validationResponse } from "#server/utils/api-validation"
import { defineAuthenticatedEventHandler, requireAuthenticatedUser } from "#server/utils/auth"

export default defineAuthenticatedEventHandler(async (event) => {
	const authenticatedUser = await requireAuthenticatedUser(event)
	const body = await readBody(event).catch(() => undefined)
	if (!body || typeof body !== "object" || Array.isArray(body))
		return validationResponse(event, "Invalid settings")

	const defaults: Record<string, unknown> = DEFAULT_USER_SETTINGS
	// Settings are written one key at a time so clients don't overwrite each other's changes.
	const update: Record<string, unknown> = {}
	for (const [key, value] of Object.entries(body)) {
		if (!Object.hasOwn(defaults, key) || typeof value !== typeof defaults[key])
			return validationResponse(event, `Invalid setting: ${key}`)
		update[`settings.${key}`] = value
	}

	if (Object.keys(update).length) await User.updateOne({ _id: authenticatedUser._id }, { $set: update })

	const user = await User.findById(authenticatedUser._id).select("settings").lean()
	return { ...DEFAULT_USER_SETTINGS, ...user?.settings }
})
