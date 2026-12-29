import mongoose, { Schema, type Model } from "mongoose"

// A single document: the lock that allows one worker at a time, and what it is doing.
const audioWorkerSchema = new Schema({
	_id: { type: String, required: true },
	owner: String,
	expiresAt: Date,
	heartbeatAt: Date,
	startedAt: Date,
	host: String,
	pid: Number,
	currentTrackId: { type: Schema.Types.ObjectId, ref: "Track" },
	processed: Number,
	failed: Number,
	rssMB: Number,
	lastError: String,
}, { versionKey: false })

export const AudioWorker =
	(mongoose.models.AudioWorker as Model<any> | undefined) ??
	(mongoose.model<any>("AudioWorker", audioWorkerSchema) as Model<any>)
