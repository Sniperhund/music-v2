import mongoose from "mongoose"
import { readBody } from "h3"
import { PlaybackEvent } from "#server/models/playback-event"
import { Track } from "#server/models/track"
import { UserActivity } from "#server/models/user-activity"
import { parseListenContext } from "#server/utils/activity"
import { defineAuthenticatedEventHandler, requireAuthenticatedUser } from "#server/utils/auth"
import { validationResponse } from "#server/utils/api-validation"
import { updateRecommendation } from "#server/utils/recommendations"
import { HEARD_FULLY_SHARE } from "#shared/utils/activity"
import { MAX_REPEATS } from "#shared/utils/coverage"

export default defineAuthenticatedEventHandler(async (event) => {
	const user = await requireAuthenticatedUser(event)
	const body = await readBody(event)
	if (
		!body ||
		typeof body.sessionId !== "string" ||
		body.sessionId.length < 1 ||
		body.sessionId.length > 100 ||
		typeof body.trackId !== "string" ||
		!mongoose.isValidObjectId(body.trackId) ||
		!Number.isFinite(body.listenedSeconds) ||
		body.listenedSeconds <= 0 ||
		(body.coveredSeconds !== undefined && (!Number.isFinite(body.coveredSeconds) || body.coveredSeconds < 0)) ||
		(body.completed !== undefined && typeof body.completed !== "boolean") ||
		typeof body.startedAt !== "string" ||
		!Number.isFinite(Date.parse(body.startedAt))
	) return validationResponse(event, "Invalid playback event")

	const track = await Track.findById(body.trackId).select("durationInSeconds")
	if (!track) return validationResponse(event, "Track does not exist")
	const durationMismatchToleranceSeconds = 1
	// Time spent listening, which repeats can take past the song's length.
	const limit = track.durationInSeconds * MAX_REPEATS
	if (body.listenedSeconds > limit + durationMismatchToleranceSeconds) {
		return validationResponse(event, "Listened time exceeds track duration")
	}
	const listenedSeconds = Math.min(body.listenedSeconds, limit)
	// How much of the song was heard. Older clients send none.
	const coveredSeconds = body.coveredSeconds === undefined
		? undefined
		: Math.min(body.coveredSeconds, track.durationInSeconds, listenedSeconds + durationMismatchToleranceSeconds)
	const minimumListenedSeconds = Math.min(30, track.durationInSeconds * 0.3)
	const existingEvent = await PlaybackEvent.exists({
		userId: user._id,
		sessionId: body.sessionId,
		trackId: track._id,
	})
	if (!existingEvent && listenedSeconds < minimumListenedSeconds) {
		return validationResponse(event, "Playback event does not meet the listening threshold")
	}

	// Reaching the end is not enough: the client may have sought there.
	const completed = body.completed === true && (coveredSeconds ?? listenedSeconds) >= track.durationInSeconds * HEARD_FULLY_SHARE

	// Where and how the play started is fixed; how it ended is only known later.
	const { endReason, shuffle, repeat, ...startContext } = parseListenContext(body)
	const latest: Record<string, unknown> = {}
	if (endReason) latest.endReason = endReason
	if (shuffle !== undefined) latest.shuffle = shuffle
	if (repeat !== undefined) latest.repeat = repeat
	const update: Record<string, unknown> = {
		$max: { listenedSeconds, ...(coveredSeconds === undefined ? {} : { coveredSeconds }) },
		$setOnInsert: {
			userId: user._id,
			sessionId: body.sessionId,
			trackId: track._id,
			startedAt: new Date(body.startedAt),
			...startContext,
		},
	}
	if (completed) update.$set = { ...latest, completed: true }
	else {
		if (Object.keys(latest).length) update.$set = latest
		update.$setOnInsert = { ...update.$setOnInsert as Record<string, unknown>, completed: false }
	}
	await PlaybackEvent.updateOne(
		{ userId: user._id, sessionId: body.sessionId, trackId: track._id },
		update,
		{ upsert: true },
	)
	// A play first recorded as a skip has now counted.
	await UserActivity.deleteOne({ userId: user._id, sessionId: body.sessionId, type: "skip" })
	await updateRecommendation(
		user._id,
		body.recommendationId,
		{
			$set: {
				sessionId: body.sessionId,
				listenedAt: new Date(),
				...(completed ? { completed } : {}),
				...(endReason === "skipped" ? { skippedAt: new Date() } : {}),
			},
			$max: { listenedSeconds },
		},
	)
	return { saved: true }
})
