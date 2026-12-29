import mongoose, { Schema, type Model } from "mongoose"

// One song offered by the station, and what became of it. Only the events that happened are set,
// so a pick with no startedAt never reached the listener and says nothing about the song.
const recommendationSchema = new Schema({
	userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
	trackId: { type: Schema.Types.ObjectId, ref: "Track", required: true },
	engine: { type: String, required: true },
	selectedAt: { type: Date, required: true },
	queuedAt: { type: Date },
	startedAt: { type: Date },
	// Heard long enough to count as a play.
	listenedAt: { type: Date },
	listenedSeconds: { type: Number, min: 0 },
	completed: { type: Boolean },
	// Left with "next".
	skippedAt: { type: Date },
	// "Not for me".
	rejectedAt: { type: Date },
	// Replaced or cleared before it played.
	discardedAt: { type: Date },
	// The play it turned into, as in PlaybackEvent.sessionId.
	sessionId: { type: String },
	// Why it was picked; see PickContext in server/utils/station.ts.
	context: { type: Schema.Types.Mixed },
})

recommendationSchema.index({ userId: 1, selectedAt: -1 })
recommendationSchema.index({ userId: 1, trackId: 1, selectedAt: -1 })

export const Recommendation =
	(mongoose.models.Recommendation as Model<any> | undefined) ??
	(mongoose.model<any>("Recommendation", recommendationSchema) as Model<any>)
