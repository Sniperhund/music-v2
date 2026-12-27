import { Party } from "#server/models/party"
import { PlaybackEvent } from "#server/models/playback-event"
import { PlaybackHandoff } from "#server/models/playback-handoff"
import { Playlist } from "#server/models/playlist"
import { User } from "#server/models/user"
import { UserActivity } from "#server/models/user-activity"
import { defineAuthenticatedEventHandler, requireAuthenticatedUser } from "#server/utils/auth"

/** Deletes everything stored about the current user. The account and its sign-ins stay. */
export default defineAuthenticatedEventHandler(async (event) => {
	const { _id: userId } = await requireAuthenticatedUser(event)
	await Promise.all([
		PlaybackEvent.deleteMany({ userId }),
		UserActivity.deleteMany({ userId }),
		PlaybackHandoff.deleteMany({ userId }),
		Playlist.deleteMany({ owner: userId }),
		Party.deleteMany({ hostId: userId }),
		Party.updateMany({ memberIds: userId }, { $pull: { memberIds: userId } }),
		User.updateOne(
			{ _id: userId },
			{ $set: { savedTracks: [], recentlyPlayedAlbums: [], likedTracks: [], dislikedTracks: [], settings: {} } },
		),
	])
	return {}
})
