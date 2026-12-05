import mongoose, { Schema, type Model } from "mongoose"

const partySchema = new Schema({
	code: { type: String, required: true, unique: true, index: true },
	hostId: { type: Schema.Types.ObjectId, ref: "User", required: true },
	memberIds: { type: [{ type: Schema.Types.ObjectId, ref: "User" }], required: true },
	lastActiveAt: { type: Date, default: Date.now, expires: 60 * 60 * 24 },
})

export const Party = (mongoose.models.Party as Model<any> | undefined) ?? mongoose.model<any>("Party", partySchema)
