import { Schema } from "mongoose"
import { DEVICE_TYPES, END_REASONS, PLAY_INTENTS, SOURCE_TYPES } from "#shared/utils/activity"

// Optional: events recorded before these were collected have none of them.
export const listenContextFields = {
	source: {
		type: new Schema(
			{
				type: { type: String, enum: SOURCE_TYPES, required: true },
				id: { type: String },
			},
			{ _id: false },
		),
	},
	intent: { type: String, enum: PLAY_INTENTS },
	endReason: { type: String, enum: END_REASONS },
	shuffle: { type: Boolean },
	repeat: { type: Boolean },
	utcOffsetMinutes: { type: Number },
	device: { type: String, enum: DEVICE_TYPES },
}
