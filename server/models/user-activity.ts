import mongoose, { Schema, type Model } from "mongoose"
import { listenContextFields } from "./listen-context"
import { CLIENT_ACTIVITY_TYPES, EXPOSURE_SURFACES, SEARCH_RESULT_TYPES, SERVER_ACTIVITY_TYPES } from "#shared/utils/activity"

// Everything about a user's behaviour that is not a counted play (see PlaybackEvent).
// Kept until explicitly removed, so it has no TTL.
const userActivitySchema = new Schema({
	userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
	type: { type: String, enum: [...CLIENT_ACTIVITY_TYPES, ...SERVER_ACTIVITY_TYPES], required: true },
	at: { type: Date, required: true, default: Date.now },
	trackId: { type: Schema.Types.ObjectId, ref: "Track" },
	playlistId: { type: Schema.Types.ObjectId, ref: "Playlist" },
	// Skips: the Howl play, as in PlaybackEvent.sessionId.
	sessionId: { type: String },
	listenedSeconds: { type: Number, min: 0 },
	// Searches.
	query: { type: String, maxlength: 200 },
	resultType: { type: String, enum: SEARCH_RESULT_TYPES },
	resultId: { type: Schema.Types.ObjectId },
	resultCount: { type: Number, min: 0 },
	// Exposures: what was shown, as track or album IDs depending on the surface.
	surface: { type: String, enum: EXPOSURE_SURFACES },
	itemIds: { type: [Schema.Types.ObjectId], default: undefined },
	...listenContextFields,
})

userActivitySchema.index({ userId: 1, at: -1 })
userActivitySchema.index({ userId: 1, sessionId: 1 })
userActivitySchema.index({ userId: 1, type: 1, at: -1 })
userActivitySchema.index({ userId: 1, trackId: 1 })

export const UserActivity =
	(mongoose.models.UserActivity as Model<any> | undefined) ??
	(mongoose.model<any>("UserActivity", userActivitySchema) as Model<any>)
