import mongoose from "mongoose"
import { readBody } from "h3"
import { UserActivity } from "#server/models/user-activity"
import { PlaybackEvent } from "#server/models/playback-event"
import { defineAuthenticatedEventHandler, requireAuthenticatedUser } from "#server/utils/auth"
import { validationResponse } from "#server/utils/api-validation"
import { isOneOf, parseListenContext } from "#server/utils/activity"
import { updateRecommendation } from "#server/utils/recommendations"
import { CLIENT_ACTIVITY_TYPES, EXPOSURE_SURFACES, SEARCH_RESULT_TYPES } from "#shared/utils/activity"

const MAX_EXPOSURE_ITEMS = 100

const isId = (value: unknown): value is string => typeof value === "string" && mongoose.isValidObjectId(value)

export default defineAuthenticatedEventHandler(async (event) => {
	const user = await requireAuthenticatedUser(event)
	const body = await readBody(event)
	if (!body || !isOneOf(CLIENT_ACTIVITY_TYPES, body.type)) return validationResponse(event, "Invalid activity")

	const activity: Record<string, unknown> = { ...parseListenContext(body), userId: user._id, type: body.type }
	if (body.type === "skip" || body.type === "queue-next" || body.type === "queue-add" || body.type === "rating-okay") {
		if (!isId(body.trackId)) return validationResponse(event, "Invalid track id")
		activity.trackId = body.trackId
	}
	if (body.type === "skip") {
		if (typeof body.sessionId !== "string" || !body.sessionId || body.sessionId.length > 100) {
			return validationResponse(event, "Invalid session id")
		}
		if (!Number.isFinite(body.listenedSeconds) || body.listenedSeconds < 0) {
			return validationResponse(event, "Invalid listened time")
		}
		// The same play may have been counted already, e.g. after the page was restored.
		if (await PlaybackEvent.exists({ userId: user._id, sessionId: body.sessionId })) return { saved: false }
		await UserActivity.updateOne(
			{ userId: user._id, sessionId: body.sessionId, type: "skip" },
			{ $set: { ...activity, sessionId: body.sessionId, listenedSeconds: body.listenedSeconds } },
			{ upsert: true },
		)
		// Closing the page or starting something else is not a skip of the recommendation.
		if (activity.endReason === "skipped") {
			await updateRecommendation(user._id, body.recommendationId, {
				$set: { skippedAt: new Date(), sessionId: body.sessionId },
				$max: { listenedSeconds: body.listenedSeconds },
			})
		}
		return { saved: true }
	}
	if (body.type === "search-click" || body.type === "search-miss") {
		const query = typeof body.query === "string" ? body.query.trim().slice(0, 200) : ""
		if (!query) return validationResponse(event, "Invalid query")
		activity.query = query
		if (Number.isInteger(body.resultCount) && body.resultCount >= 0) activity.resultCount = body.resultCount
		if (body.type === "search-click") {
			if (!isOneOf(SEARCH_RESULT_TYPES, body.resultType) || !isId(body.resultId)) {
				return validationResponse(event, "Invalid search result")
			}
			activity.resultType = body.resultType
			activity.resultId = body.resultId
		}
	}
	if (body.type === "exposure") {
		const { surface, itemIds } = body
		if (
			!isOneOf(EXPOSURE_SURFACES, surface) ||
			!Array.isArray(itemIds) ||
			!itemIds.length ||
			itemIds.length > MAX_EXPOSURE_ITEMS ||
			!itemIds.every(isId)
		) return validationResponse(event, "Invalid exposure")
		activity.surface = surface
		activity.itemIds = itemIds
	}

	await UserActivity.create(activity)
	return { saved: true }
})
