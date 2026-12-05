import { createError } from "h3"
import { Party } from "#server/models/party"

export async function getPartyForMember(code: string, userId: unknown) {
	const party = await Party.findOne({ code: code.toUpperCase(), memberIds: userId, lastActiveAt: { $gt: new Date(Date.now() - 24 * 60 * 60 * 1000) } } as any)
	if (!party) throw createError({ statusCode: 404, statusMessage: "Party not found" })
	return party
}
