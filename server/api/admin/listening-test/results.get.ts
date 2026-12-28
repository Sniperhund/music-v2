import { defineAuthenticatedEventHandler, requireAuthenticatedUser } from "#server/utils/auth"
import { getListeningRatings, getListeningTest, getListeningTestTracks } from "#server/utils/listening-test"
import { listeningTestProgress, summarizeListeningTest } from "#server/utils/listening-test-results"

export default defineAuthenticatedEventHandler(async (event) => {
	const user = await requireAuthenticatedUser(event, true)
	const definition = await getListeningTest()
	if (!definition) return null
	const [tracks, ratings] = await Promise.all([
		getListeningTestTracks(definition),
		getListeningRatings(user._id, definition.id),
	])
	const pairs = definition.seeds.flatMap((seed, index) =>
		tracks.has(seed.trackId)
			? seed.candidates.filter((candidate) => tracks.has(candidate.trackId)).map((candidate) => ({
					...candidate,
					seed: index,
					genre: seed.genre,
					seedId: seed.trackId,
					candidateId: candidate.trackId,
					ratings: ratings.get(`${seed.trackId}:${candidate.trackId}`) ?? {},
				}))
			: [],
	)
	const { ready, songsLeft, rated } = listeningTestProgress(Object.keys(definition.models), pairs)
	// The models stay hidden until there is enough to say something about them.
	if (!ready) return { complete: false as const, songsLeft, rated: rated.length, total: pairs.length }
	return {
		complete: true as const,
		rated: rated.length,
		total: pairs.length,
		tracks: Object.fromEntries(tracks),
		...summarizeListeningTest(definition, rated),
	}
})
