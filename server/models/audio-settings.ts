import mongoose, { Schema, type Model } from "mongoose"
import { AUDIO_MODES } from "#shared/utils/audio"

// A single document of what an admin changed. Anything unset keeps its default.
const audioSettingsSchema = new Schema({
	_id: { type: String, required: true },
	values: { type: Schema.Types.Mixed, default: {} },
	overrides: {
		type: [new Schema({
			userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
			mode: { type: String, enum: AUDIO_MODES, required: true },
		}, { _id: false })],
		default: [],
	},
	// Goes up with every change, so a recorded pick says which settings made it.
	version: { type: Number, required: true, default: 0 },
	updatedAt: Date,
}, { minimize: false, versionKey: false })

export const AudioSettingsDocument =
	(mongoose.models.AudioSettings as Model<any> | undefined) ??
	(mongoose.model<any>("AudioSettings", audioSettingsSchema) as Model<any>)
