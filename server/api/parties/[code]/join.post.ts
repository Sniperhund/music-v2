import { createError, getRouterParam } from "h3"
import { Party } from "#server/models/party"
import { defineAuthenticatedEventHandler, requireAuthenticatedUser } from "#server/utils/auth"

export default defineAuthenticatedEventHandler(async (event) => {
	const user = await requireAuthenticatedUser(event)
	const code = getRouterParam(event, "code")?.trim().toUpperCase()
	if (!code || !/^[A-F0-9]{6}$/.test(code)) throw createError({ statusCode: 404, statusMessage: "Party not found" })
	const party = await Party.findOne({ code, lastActiveAt: { $gt: new Date(Date.now() - 24 * 60 * 60 * 1000) } } as any)
	if (!party) throw createError({ statusCode: 404, statusMessage: "Party not found" })
	party.memberIds.addToSet(user._id)
	party.lastActiveAt = new Date()
	await party.save()
	return { code: party.code, isHost: String(party.hostId) === String(user._id) }
})
