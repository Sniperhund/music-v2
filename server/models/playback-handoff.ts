import mongoose, { Schema, type Model } from "mongoose"

const playbackHandoffSchema = new Schema({
	userId: { type: Schema.Types.ObjectId, ref: "User", required: true, unique: true },
	currentTrackId: { type: Schema.Types.ObjectId, ref: "Track", required: true },
	position: { type: Number, required: true, min: 0 },
	queueTrackIds: { type: [Schema.Types.ObjectId], ref: "Track", required: true },
	remainingTrackIds: { type: [Schema.Types.ObjectId], ref: "Track", required: true },
	historyTrackIds: { type: [Schema.Types.ObjectId], ref: "Track", required: true },
	repeat: { type: Boolean, required: true },
	repeatOnce: { type: Boolean, required: true },
	wasPlaying: { type: Boolean, required: true },
	station: { type: Boolean, default: false },
	// The current song's listen, so another device continues it instead of starting a second one.
	listen: { type: Schema.Types.Mixed },
	// The station's upcoming song, so its outcome is still recorded.
	pick: { type: Schema.Types.Mixed },
	expiresAt: { type: Date, required: true, index: { expires: 0 } },
	updatedAt: { type: Date, required: true },
})

export const PlaybackHandoff =
	(mongoose.models.PlaybackHandoff as Model<any> | undefined) ??
	(mongoose.model<any>("PlaybackHandoff", playbackHandoffSchema) as Model<any>)
