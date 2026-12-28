import { defineAuthenticatedEventHandler, requireAuthenticatedUser } from "#server/utils/auth"
import { getListeningRatings, getListeningTest, getListeningTestTracks } from "#server/utils/listening-test"
import type { ListeningTestView } from "#shared/utils/listening-test"

// Sends nothing about which model chose what, or how highly.
export default defineAuthenticatedEventHandler(async (event): Promise<ListeningTestView | null> => {
	const user = await requireAuthenticatedUser(event, true)
	const definition = await getListeningTest()
	if (!definition) return null
	const [tracks, ratings] = await Promise.all([
		getListeningTestTracks(definition),
		getListeningRatings(user._id, definition.id),
	])
	return {
		id: definition.id,
		seeds: definition.seeds.flatMap((seed) => {
			const track = tracks.get(seed.trackId)
			if (!track) return []
			const candidates = seed.candidates.flatMap(({ trackId }) => {
				const candidate = tracks.get(trackId)
				return candidate ? [{ ...candidate, ratings: ratings.get(`${seed.trackId}:${trackId}`) ?? {} }] : []
			})
			return [{ track, candidates }]
		}),
	}
})
