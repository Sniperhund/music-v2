import mongoose, { Schema, type Model } from "mongoose"
import "./track"
import { listenContextFields } from "./listen-context"

const playbackEventSchema = new Schema({
	userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
	sessionId: { type: String, required: true },
	trackId: { type: Schema.Types.ObjectId, ref: "Track", required: true },
	startedAt: { type: Date, required: true },
	// Time spent listening, repeats included.
	listenedSeconds: { type: Number, required: true, min: 0 },
	// How much of the song was heard, each part once. Absent on plays recorded before this was measured.
	coveredSeconds: { type: Number, min: 0 },
	completed: { type: Boolean, required: true, default: false },
	...listenContextFields,
})

playbackEventSchema.index({ userId: 1, startedAt: -1 })
playbackEventSchema.index({ userId: 1, trackId: 1 })
playbackEventSchema.index({ userId: 1, sessionId: 1 }, { unique: true })

export const PlaybackEvent =
	(mongoose.models.PlaybackEvent as Model<any> | undefined) ??
	(mongoose.model<any>("PlaybackEvent", playbackEventSchema) as Model<any>)
