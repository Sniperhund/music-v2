import { randomBytes } from "node:crypto"
import { createError } from "h3"
import { Party } from "#server/models/party"
import { defineAuthenticatedEventHandler, requireAuthenticatedUser } from "#server/utils/auth"

export default defineAuthenticatedEventHandler(async (event) => {
	const user = await requireAuthenticatedUser(event)
	let party
	for (let attempt = 0; attempt < 5; attempt++) {
		const code = randomBytes(3).toString("hex").toUpperCase()
		try {
			party = await Party.create({ code, hostId: user._id, memberIds: [user._id] })
			break
		} catch (error) {
			if ((error as { code?: number }).code !== 11000) throw error
		}
	}
	if (!party) throw createError({ statusCode: 500, statusMessage: "Could not create party" })
	return { code: party.code, isHost: true }
})
