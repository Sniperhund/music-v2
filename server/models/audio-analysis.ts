import mongoose, { Schema, type Model } from "mongoose"

// One vector per track and model. `fileDir` says which audio it came from: readers ignore it once the track's differs.
const audioAnalysisSchema = new Schema({
	trackId: { type: Schema.Types.ObjectId, ref: "Track", required: true },
	model: { type: String, required: true },
	fileDir: { type: String, required: true },
	// Little-endian 32-bit floats.
	embedding: { type: Buffer, required: true },
	windows: { type: Number, required: true },
	analyzedAt: { type: Date, required: true },
})

audioAnalysisSchema.index({ trackId: 1, model: 1 }, { unique: true })
audioAnalysisSchema.index({ model: 1 })

export const AudioAnalysis =
	(mongoose.models.AudioAnalysis as Model<any> | undefined) ??
	(mongoose.model<any>("AudioAnalysis", audioAnalysisSchema) as Model<any>)
