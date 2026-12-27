import { getQuery } from "h3"
import { Track } from "#server/models/track"
import { defineAuthenticatedEventHandler, requireAuthenticatedUser } from "#server/utils/auth"
import { parseMongoIds, validationResponse } from "#server/utils/api-validation"
import { pickStationTrackIds } from "#server/utils/station"
import { recordActivity } from "#server/utils/activity"

// One song at a time, so each pick can use everything known so far.
const STATION_BATCH_SIZE = 1

export default defineAuthenticatedEventHandler(async (event) => {
	const user = await requireAuthenticatedUser(event)
	const { exclude } = getQuery(event)
	const parsedExclude = exclude === undefined ? { value: [] } : parseMongoIds(exclude)
	if ("error" in parsedExclude) return validationResponse(event, parsedExclude.error)

	const ids = await pickStationTrackIds(user._id, parsedExclude.value, STATION_BATCH_SIZE)
	if (ids.length) await recordActivity(user._id, [{ type: "exposure", surface: "station", itemIds: ids }])
	const tracks = await Track.find({ _id: { $in: ids } })
		.populate({
			path: "album",
			select: "-artists",
			populate: { path: "genre" },
		})
		.populate("artists")
		.exec()
	const tracksById = new Map(tracks.map((track) => [String(track._id), track]))
	return ids.flatMap((id) => tracksById.get(id) ?? [])
})
