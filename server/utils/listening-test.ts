import { ListeningRating } from "#server/models/listening-rating"
import { Track } from "#server/models/track"
import "#server/models/artist"
import type { ListeningTestDefinition, ListeningTestTrack } from "#shared/utils/listening-test"

export async function getListeningTest() {
	return await useStorage("assets:server").getItem<ListeningTestDefinition>("listening-test.json")
}

/** The test's tracks by ID. Ones deleted since it was made are missing. */
export async function getListeningTestTracks(definition: ListeningTestDefinition) {
	const ids = definition.seeds.flatMap((seed) => [seed.trackId, ...seed.candidates.map((candidate) => candidate.trackId)])
	const tracks = await Track.find({ _id: { $in: ids } })
		.select("name artists fileDir")
		.populate("artists", "name")
		.lean<any[]>()
	return new Map<string, ListeningTestTrack>(tracks.map((track) => [String(track._id), {
		_id: String(track._id),
		name: track.name,
		artists: (track.artists ?? []).map((artist: { name: string }) => artist.name),
		fileDir: track.fileDir,
	}]))
}

/** A user's answers, keyed by "seedId:candidateId". */
export async function getListeningRatings(userId: unknown, testId: string) {
	const ratings = await ListeningRating.find({ userId, testId }).lean<any[]>()
	return new Map(ratings.map((rating) => [`${rating.seedId}:${rating.candidateId}`, {
		similarity: rating.similarity as number | undefined,
		recommendation: rating.recommendation as number | undefined,
		comment: rating.comment as string | undefined,
	}]))
}
