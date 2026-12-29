import { getQuery } from "h3"
import { Track } from "#server/models/track"
import "#server/models/artist"
import { parseMongoId, validationResponse } from "#server/utils/api-validation"
import { defineAuthenticatedEventHandler, requireAuthenticatedUser } from "#server/utils/auth"
import { getAudioIndex } from "#server/utils/audio/index-cache"

const NEIGHBOURS = 15

const describe = (track: any) => ({
	id: String(track._id),
	name: track.name as string,
	artists: (track.artists ?? []).map((artist: any) => artist.name as string).join(", "),
	fileDir: track.fileDir as string,
})

// Without trackId the analysed tracks, with it the tracks that sound most like that one.
export default defineAuthenticatedEventHandler(async (event) => {
	await requireAuthenticatedUser(event, true, { allowBearer: true, skipOriginCheck: true })
	const { trackId } = getQuery(event)
	const index = await getAudioIndex()
	const load = async (ids: string[]) => {
		const tracks = await Track.find({ _id: { $in: ids } }).select("name artists fileDir").populate("artists", "name").lean<any[]>()
		return new Map(tracks.map((track) => [String(track._id), describe(track)]))
	}
	if (trackId === undefined) {
		const tracks = await load(index.ids)
		return { tracks: [...tracks.values()].sort((a, b) => a.name.localeCompare(b.name)), neighbours: [] }
	}
	const parsed = parseMongoId(trackId)
	if ("error" in parsed) return validationResponse(event, parsed.error)
	const nearest = index.nearest(String(parsed.value), NEIGHBOURS)
	const tracks = await load(nearest.map((entry) => entry.id))
	return {
		tracks: [],
		neighbours: nearest.flatMap((entry) => {
			const track = tracks.get(entry.id)
			return track ? [{ ...track, similarity: entry.similarity, percentile: entry.percentile }] : []
		}),
	}
})
