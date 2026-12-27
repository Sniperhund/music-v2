import { getQuery } from "h3"
import { PlaybackEvent } from "#server/models/playback-event"
import { Playlist } from "#server/models/playlist"
import { User } from "#server/models/user"
import { UserActivity } from "#server/models/user-activity"
import { defineAuthenticatedEventHandler, requireAuthenticatedUser } from "#server/utils/auth"
import { parseMongoId, validationResponse } from "#server/utils/api-validation"
import { recordActivity } from "#server/utils/activity"

// Up to this many earlier plays and skips, how the user likes a song is still unclear.
const UNSURE_LISTENS = 2
// Songs played after one question before the next, and before the first.
const PLAYS_BETWEEN_PROMPTS = 20

/** Whether to ask the user about a song. Answering yes counts as having asked. */
export default defineAuthenticatedEventHandler(async (event) => {
	const { _id: userId } = await requireAuthenticatedUser(event)
	const query = getQuery(event)
	const parsedId = parseMongoId(query.id)
	if ("error" in parsedId) return validationResponse(event, parsedId.error)
	const trackId = parsedId.value
	// The play in progress, which does not count as something already known.
	const { sessionId } = query
	if (typeof sessionId !== "string" || !sessionId || sessionId.length > 100) {
		return validationResponse(event, "Invalid session id")
	}

	const lastAsked = await UserActivity.findOne({ userId, type: "rating-asked" })
		.sort({ at: -1 })
		.select("at")
		.lean<{ at: Date }>()
	const playsSince = await PlaybackEvent.countDocuments({
		userId,
		sessionId: { $ne: sessionId },
		...(lastAsked ? { startedAt: { $gt: lastAsked.at } } : {}),
	})
	if (playsSince < PLAYS_BETWEEN_PROMPTS) return { ask: false }

	// Anything the user has said or done on purpose settles it, as does having been asked.
	const [marked, acted, playlisted, plays, skips] = await Promise.all([
		User.exists({ _id: userId, $or: [{ savedTracks: trackId }, { likedTracks: trackId }, { dislikedTracks: trackId }] }),
		UserActivity.exists({ userId, trackId, type: { $in: ["rating-asked", "queue-next", "queue-add"] } }),
		Playlist.exists({ owner: userId, tracks: trackId }),
		PlaybackEvent.countDocuments({ userId, trackId, sessionId: { $ne: sessionId } }),
		UserActivity.countDocuments({ userId, trackId, type: "skip", sessionId: { $ne: sessionId } }),
	])
	const ask = !marked && !acted && !playlisted && plays + skips <= UNSURE_LISTENS
	if (ask) await recordActivity(userId, [{ type: "rating-asked", trackId }])
	return { ask }
})
