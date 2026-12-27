import { PlaybackEvent } from "#server/models/playback-event"
import { Playlist } from "#server/models/playlist"
import { User } from "#server/models/user"
import { UserActivity } from "#server/models/user-activity"
import { defineAuthenticatedEventHandler, requireAuthenticatedUser } from "#server/utils/auth"

/** How much of each kind of data is stored about the current user. */
export default defineAuthenticatedEventHandler(async (event) => {
	const { _id: userId } = await requireAuthenticatedUser(event)
	const [user, playCount, activity, playlistCount] = await Promise.all([
		User.findById(userId)
			.select("savedTracks likedTracks dislikedTracks recentlyPlayedAlbums")
			.lean<{ savedTracks?: unknown[]; likedTracks?: unknown[]; dislikedTracks?: unknown[]; recentlyPlayedAlbums?: unknown[] }>(),
		PlaybackEvent.countDocuments({ userId }),
		UserActivity.aggregate<{ _id: string; count: number }>([
			{ $match: { userId } },
			{ $group: { _id: "$type", count: { $sum: 1 } } },
		]),
		Playlist.countDocuments({ owner: userId }),
	])
	const counts = new Map(activity.map((entry) => [entry._id, entry.count]))
	const count = (...types: string[]) => types.reduce((sum, type) => sum + (counts.get(type) ?? 0), 0)

	return {
		playCount,
		skipCount: count("skip"),
		queueCount: count("queue-next", "queue-add"),
		searchCount: count("search-click", "search-miss"),
		exposureCount: count("exposure"),
		savedCount: user?.savedTracks?.length ?? 0,
		likedCount: user?.likedTracks?.length ?? 0,
		dislikedCount: user?.dislikedTracks?.length ?? 0,
		recentAlbumCount: user?.recentlyPlayedAlbums?.length ?? 0,
		playlistCount,
	}
})
