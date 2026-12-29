import { readBody } from "h3"
import { User } from "#server/models/user"
import { parseMongoId, validationResponse } from "#server/utils/api-validation"
import { defineAuthenticatedEventHandler, requireAuthenticatedUser } from "#server/utils/auth"
import { setAccountOverride, updateAudioSettings } from "#server/utils/audio/settings"
import { AUDIO_MODES, type AudioMode } from "#shared/utils/audio"

// Either { settings } or { override: { userId, mode } }, where a null mode removes it.
export default defineAuthenticatedEventHandler(async (event) => {
	await requireAuthenticatedUser(event, true)
	const body = await readBody(event)
	if (body?.override) {
		const parsed = parseMongoId(body.override.userId)
		if ("error" in parsed) return validationResponse(event, parsed.error)
		const mode = body.override.mode as AudioMode | null
		if (mode !== null && !AUDIO_MODES.includes(mode)) return validationResponse(event, "Unknown mode")
		if (mode !== null && !(await User.exists({ _id: parsed.value }))) return validationResponse(event, "User does not exist")
		await setAccountOverride(parsed.value, mode)
	} else if (body?.settings && typeof body.settings === "object") {
		await updateAudioSettings(body.settings)
	} else return validationResponse(event, "Nothing to change")
	return { saved: true }
})
