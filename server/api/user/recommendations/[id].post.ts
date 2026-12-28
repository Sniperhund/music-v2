import { getRouterParam, readBody } from "h3"
import { defineAuthenticatedEventHandler, requireAuthenticatedUser } from "#server/utils/auth"
import { parseMongoId, validationResponse } from "#server/utils/api-validation"
import { updateRecommendation } from "#server/utils/recommendations"
import { RECOMMENDATION_EVENTS } from "#shared/utils/activity"
import { isOneOf } from "#server/utils/activity"

/** What happened to an offered song before it was listened to or skipped. */
export default defineAuthenticatedEventHandler(async (event) => {
	const user = await requireAuthenticatedUser(event)
	const parsedId = parseMongoId(getRouterParam(event, "id"))
	if ("error" in parsedId) return validationResponse(event, parsedId.error)
	const body = await readBody(event)
	if (!body || !isOneOf(RECOMMENDATION_EVENTS, body.event)) return validationResponse(event, "Invalid recommendation event")
	const sessionId = typeof body.sessionId === "string" && body.sessionId.length <= 100 ? body.sessionId : undefined

	// Requests can arrive out of order: having started outweighs having been discarded.
	const now = new Date()
	if (body.event === "queued") {
		await updateRecommendation(user._id, parsedId.value, { $set: { queuedAt: now } }, { queuedAt: null })
	} else if (body.event === "started") {
		await updateRecommendation(
			user._id,
			parsedId.value,
			{ $set: { startedAt: now, sessionId }, $unset: { discardedAt: 1 } },
			{ startedAt: null },
		)
	} else {
		await updateRecommendation(user._id, parsedId.value, { $set: { discardedAt: now } }, { startedAt: null })
	}
	return { saved: true }
})
