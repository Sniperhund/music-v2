import mongoose, { Schema, type Model } from "mongoose"

// Answers to the temporary listening test. Separate from listening history and recommendations.
const listeningRatingSchema = new Schema(
	{
		userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
		testId: { type: String, required: true },
		seedId: { type: Schema.Types.ObjectId, ref: "Track", required: true },
		candidateId: { type: Schema.Types.ObjectId, ref: "Track", required: true },
		similarity: { type: Number, min: 0, max: 5 },
		recommendation: { type: Number, min: 0, max: 5 },
		comment: { type: String, maxlength: 1000 },
	},
	{ timestamps: true },
)

listeningRatingSchema.index({ userId: 1, testId: 1, seedId: 1, candidateId: 1 }, { unique: true })

export const ListeningRating =
	(mongoose.models.ListeningRating as Model<any> | undefined) ??
	(mongoose.model<any>("ListeningRating", listeningRatingSchema) as Model<any>)
