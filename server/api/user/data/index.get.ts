import { PlaybackEvent } from "#server/models/playback-event"
import { Playlist } from "#server/models/playlist"
import { User } from "#server/models/user"
import { UserActivity } from "#server/models/user-activity"
import { defineAuthenticatedEventHandler, requireAuthenticatedUser } from "#server/utils/auth"
import { getReplayStats } from "#server/utils/replay"

/** A readable overview of what is stored about the current user. */
export default defineAuthenticatedEventHandler(async (event) => {
	const { _id: userId } = await requireAuthenticatedUser(event)
	const [user, stats, trackIds, hours, activity, playlistCount] = await Promise.all([
		User.findById(userId)
			.select("createdAt savedTracks likedTracks dislikedTracks")
			.lean<{ createdAt?: Date; savedTracks?: unknown[]; likedTracks?: unknown[]; dislikedTracks?: unknown[] }>(),
		getReplayStats(userId),
		PlaybackEvent.distinct("trackId", { userId }),
		// The listener's own hour of day, so only plays that recorded their UTC offset.
		PlaybackEvent.aggregate<{ _id: number; seconds: number }>([
			{ $match: { userId, utcOffsetMinutes: { $exists: true } } },
			{
				$group: {
					_id: { $hour: { $add: ["$startedAt", { $multiply: ["$utcOffsetMinutes", 60_000] }] } },
					seconds: { $sum: "$listenedSeconds" },
				},
			},
			{ $sort: { seconds: -1 } },
			{ $limit: 1 },
		]),
		UserActivity.aggregate<{ _id: string; count: number }>([
			{ $match: { userId } },
			{ $group: { _id: "$type", count: { $sum: 1 } } },
		]),
		Playlist.countDocuments({ owner: userId }),
	])
	const counts = new Map(activity.map((entry) => [entry._id, entry.count]))
	const topTrack = stats.tracks[0]
	const topArtist = stats.artists[0]

	return {
		memberSince: user?.createdAt,
		playCount: stats.totals.playCount,
		listenedSeconds: stats.totals.listenedSeconds,
		activeDays: stats.totals.activeDays,
		trackCount: trackIds.length,
		skipCount: counts.get("skip") ?? 0,
		searchCount: (counts.get("search-click") ?? 0) + (counts.get("search-miss") ?? 0),
		savedCount: user?.savedTracks?.length ?? 0,
		likedCount: user?.likedTracks?.length ?? 0,
		dislikedCount: user?.dislikedTracks?.length ?? 0,
		playlistCount,
		topTrack: topTrack ? { name: topTrack.track.name, playCount: topTrack.playCount } : null,
		topArtist: topArtist ? { name: topArtist.artist.name, listenedSeconds: topArtist.listenedSeconds } : null,
		favouriteHour: hours[0]?._id ?? null,
	}
})
