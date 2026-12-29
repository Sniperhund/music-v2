import mongoose, { Schema, type Model } from "mongoose"

export const AUDIO_JOB_STATUSES = ["pending", "running", "done", "failed"] as const

const audioJobSchema = new Schema({
	trackId: { type: Schema.Types.ObjectId, ref: "Track", required: true },
	model: { type: String, required: true },
	fileDir: { type: String, required: true },
	status: { type: String, enum: AUDIO_JOB_STATUSES, required: true, default: "pending" },
	priority: { type: Number, required: true, default: 0 },
	attempts: { type: Number, required: true, default: 0 },
	availableAt: { type: Date, required: true },
	leaseOwner: String,
	leaseExpiresAt: Date,
	error: String,
	startedAt: Date,
	finishedAt: Date,
	durationMs: Number,
})

audioJobSchema.index({ trackId: 1, model: 1 }, { unique: true })
audioJobSchema.index({ model: 1, status: 1, priority: -1, availableAt: 1 })

export const AudioJob =
	(mongoose.models.AudioJob as Model<any> | undefined) ??
	(mongoose.model<any>("AudioJob", audioJobSchema) as Model<any>)
