import { readBody } from "h3"
import { ListeningRating } from "#server/models/listening-rating"
import { defineAuthenticatedEventHandler, requireAuthenticatedUser } from "#server/utils/auth"
import { validationResponse } from "#server/utils/api-validation"
import { getListeningTest } from "#server/utils/listening-test"
import { RATING_KINDS } from "#shared/utils/listening-test"

export default defineAuthenticatedEventHandler(async (event) => {
	const user = await requireAuthenticatedUser(event, true)
	const body = await readBody(event)
	const definition = await getListeningTest()
	const seed = definition?.seeds.find((entry) => entry.trackId === body?.seedId)
	if (!definition || !seed?.candidates.some((candidate) => candidate.trackId === body.candidateId)) {
		return validationResponse(event, "That pair is not part of the listening test")
	}

	const set: Record<string, unknown> = {}
	const unset: Record<string, 1> = {}
	for (const kind of RATING_KINDS) {
		if (body[kind] === undefined) continue
		if (body[kind] === null) {
			unset[kind] = 1
			continue
		}
		if (!Number.isInteger(body[kind]) || body[kind] < 0 || body[kind] > 5) return validationResponse(event, "Invalid rating")
		set[kind] = body[kind]
	}
	if (body.comment !== undefined) {
		if (typeof body.comment !== "string") return validationResponse(event, "Invalid comment")
		set.comment = body.comment.trim().slice(0, 1000)
	}
	await ListeningRating.updateOne(
		{ userId: user._id, testId: definition.id, seedId: seed.trackId, candidateId: body.candidateId },
		{ $set: set, $unset: unset },
		{ upsert: true },
	)
	return { saved: true }
})
