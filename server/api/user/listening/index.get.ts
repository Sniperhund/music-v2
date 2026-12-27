import { getQuery } from "h3"
import { Artist } from "#server/models/artist"
import { PlaybackEvent } from "#server/models/playback-event"
import { Track } from "#server/models/track"
import { User } from "#server/models/user"
import { UserActivity } from "#server/models/user-activity"
import { defineAuthenticatedEventHandler, requireAuthenticatedUser } from "#server/utils/auth"
import { validationResponse } from "#server/utils/api-validation"
import { isOneOf } from "#server/utils/activity"
import { summarizeListening, type ListenedPlay, type SkippedPlay } from "#server/utils/listening"
import { summarizeLyrics } from "#server/utils/track-lyrics"
import { LISTENING_RANGES } from "#shared/utils/listening"

const TASTE_COUNT = 5

/** What the current user has been listening to in a period. */
export default defineAuthenticatedEventHandler(async (event) => {
	const { _id: userId } = await requireAuthenticatedUser(event)
	const query = getQuery(event)
	const range = query.range ?? "30d"
	const utcOffsetMinutes = Number(query.utcOffsetMinutes ?? 0)
	if (!isOneOf(LISTENING_RANGES, range)) return validationResponse(event, "Invalid range")
	if (!Number.isInteger(utcOffsetMinutes) || Math.abs(utcOffsetMinutes) > 14 * 60) {
		return validationResponse(event, "Invalid UTC offset")
	}

	const [user, events, skips] = await Promise.all([
		User.findById(userId)
			.select("createdAt savedTracks likedTracks dislikedTracks")
			.lean<{ createdAt?: Date; savedTracks?: unknown[]; likedTracks?: unknown[]; dislikedTracks?: unknown[] }>(),
		PlaybackEvent.find({ userId })
			.sort({ startedAt: 1 })
			.select("-_id trackId startedAt listenedSeconds completed utcOffsetMinutes source.type device endReason")
			.lean<Array<Omit<ListenedPlay, "trackId"> & { trackId: unknown }>>(),
		UserActivity.find({ userId, type: "skip" }).select("-_id at endReason utcOffsetMinutes").lean<SkippedPlay[]>(),
	])
	const plays = events.map((play) => ({ ...play, trackId: String(play.trackId) }))
	const known = await Track.find({ _id: { $in: [...new Set(plays.map((play) => play.trackId))] } })
		.select("artists")
		.lean<Array<{ _id: unknown; artists: unknown[] }>>()
	const artistsByTrack = new Map(known.map((track) => [String(track._id), track.artists.map(String)]))

	const { since, topTracks, topArtists, lastPlayed, ...summary } = summarizeListening({
		plays,
		skips,
		artistsByTrack,
		range,
		now: new Date(),
		utcOffsetMinutes,
	})

	// Only choices that still stand: an unliked song is not shown as liked.
	const standing = {
		like: new Set(user?.likedTracks?.map(String)),
		dislike: new Set(user?.dislikedTracks?.map(String)),
		save: new Set(user?.savedTracks?.map(String)),
	}
	const choices = await UserActivity.find({
		userId,
		type: { $in: Object.keys(standing) },
		...(since ? { at: { $gte: since } } : {}),
	})
		.sort({ at: -1 })
		.select("-_id type trackId at")
		.lean<Array<{ type: keyof typeof standing; trackId: unknown; at: Date }>>()
	const seen = new Set<string>()
	const taste = choices
		.map((choice) => ({ ...choice, trackId: String(choice.trackId) }))
		.filter((choice) => {
			const key = `${choice.type}:${choice.trackId}`
			if (seen.has(key) || !standing[choice.type].has(choice.trackId)) return false
			seen.add(key)
			return true
		})
		.slice(0, TASTE_COUNT)

	const trackIds = [
		...topTracks.map((entry) => entry.id),
		...taste.map((choice) => choice.trackId),
		...(lastPlayed ? [lastPlayed.trackId] : []),
	]
	const [tracks, artists] = await Promise.all([
		Track.find({ _id: { $in: trackIds } })
			.populate("artists", "name")
			.populate("album", "name file verification")
			.lean<any[]>(),
		Artist.find({ _id: { $in: topArtists.map((entry) => entry.id) } }).lean<any[]>(),
	])
	const trackById = new Map(tracks.map((track) => [String(track._id), { ...track, lyrics: summarizeLyrics(track.lyrics) }]))
	const artistById = new Map(artists.map((artist) => [String(artist._id), artist]))

	return {
		...summary,
		memberSince: user?.createdAt,
		topTracks: topTracks.flatMap(({ id, playCount }) => {
			const track = trackById.get(id)
			return track ? [{ track, playCount }] : []
		}),
		topArtists: topArtists.flatMap(({ id, playCount }) => {
			const artist = artistById.get(id)
			return artist ? [{ artist, playCount }] : []
		}),
		taste: taste.flatMap(({ type, trackId, at }) => {
			const track = trackById.get(trackId)
			return track ? [{ type, at, track }] : []
		}),
		// The newest play of all, whatever the period.
		lastPlayed: lastPlayed && trackById.has(lastPlayed.trackId)
			? { at: lastPlayed.at, track: trackById.get(lastPlayed.trackId) }
			: null,
	}
})
