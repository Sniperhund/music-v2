import { getQuery } from "h3"
import { Track } from "#server/models/track"
import { defineAuthenticatedEventHandler, requireAuthenticatedUser } from "#server/utils/auth"
import { parseMongoIds, validationResponse } from "#server/utils/api-validation"
import { pickStationTracks } from "#server/utils/station"
import { Recommendation } from "#server/models/recommendation"
import { STATION_ENGINE } from "#server/utils/recommendations"

// One song at a time, so each pick can use everything known so far.
const STATION_BATCH_SIZE = 1

export default defineAuthenticatedEventHandler(async (event) => {
	const user = await requireAuthenticatedUser(event)
	const { exclude } = getQuery(event)
	const parsedExclude = exclude === undefined ? { value: [] } : parseMongoIds(exclude)
	if ("error" in parsedExclude) return validationResponse(event, parsedExclude.error)

	const picks = await pickStationTracks(user._id, parsedExclude.value, STATION_BATCH_SIZE)
	const ids = picks.map((pick) => pick.id)
	const contexts = new Map(picks.map((pick) => [pick.id, pick.context]))
	const tracks = await Track.find({ _id: { $in: ids } })
		.populate({
			path: "album",
			select: "-artists",
			populate: { path: "genre" },
		})
		.populate("artists")
		.exec()
	const tracksById = new Map(tracks.map((track) => [String(track._id), track]))
	const found = ids.flatMap((id) => tracksById.get(id) ?? [])
	const selectedAt = new Date()
	const recommendations = await Recommendation.insertMany(
		found.map((track) => ({ userId: user._id, trackId: track._id, engine: STATION_ENGINE, selectedAt, context: contexts.get(String(track._id)) })),
	)
	return found.map((track, index) => ({ ...track.toJSON(), recommendationId: String(recommendations[index]!._id) }))
})
