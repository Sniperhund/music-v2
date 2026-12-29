import { AudioSettingsDocument } from "#server/models/audio-settings"
import { ListeningRating } from "#server/models/listening-rating"
import { Party } from "#server/models/party"
import { PlaybackEvent } from "#server/models/playback-event"
import { PlaybackHandoff } from "#server/models/playback-handoff"
import { Playlist } from "#server/models/playlist"
import { Recommendation } from "#server/models/recommendation"
import { UserActivity } from "#server/models/user-activity"

/** Removes what is stored about a user outside their User document. A new per-user collection belongs here. */
export async function deleteUserData(userId: unknown) {
	await Promise.all([
		PlaybackEvent.deleteMany({ userId }),
		UserActivity.deleteMany({ userId }),
		PlaybackHandoff.deleteMany({ userId }),
		Recommendation.deleteMany({ userId }),
		ListeningRating.deleteMany({ userId }),
		AudioSettingsDocument.updateMany({}, { $pull: { overrides: { userId } } }),
		Playlist.deleteMany({ owner: userId }),
		Party.deleteMany({ hostId: userId }),
		Party.updateMany({ memberIds: userId }, { $pull: { memberIds: userId } }),
	])
}
