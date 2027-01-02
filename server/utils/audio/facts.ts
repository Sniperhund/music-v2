// A few facts about how a listener's songs sound. Pure, so they can be tested.
import type { AudioIndex } from "#server/utils/audio/index-cache"

// Below this many analysed songs a "typical" or "odd" one means little.
export const MIN_FACT_SONGS = 5
// The most played songs stand for the period, to bound the work.
const MAX_FACT_SONGS = 100
// At or above this two recordings are taken to be the same song.
const SAME_SONG = 0.95
// Only pairs more alike than this share of the catalogue's pairs are worth pointing out.
const NOTABLE = 0.9

export interface SoundFacts {
	songCount: number
	// Mean percentile of the listener's song pairs: 0.5 is no more alike than any two songs.
	sameness: number
	signatureId: string
	oddOneId: string
	twins: { trackIds: [string, string]; percentile: number } | null
	// A song never played that sounds close to the signature song.
	discovery: { trackId: string; percentile: number } | null
}

export function soundFacts({ index, played, artists, unheardIds }: {
	index: AudioIndex
	// Songs played in the period, most played first.
	played: { trackId: string; playCount: number }[]
	// Artist IDs of each song that still exists.
	artists: ReadonlyMap<string, string[]>
	// Songs that could be suggested: never played and not disliked.
	unheardIds: ReadonlySet<string>
}): SoundFacts | null {
	const songs = played
		.filter((song) => index.has(song.trackId) && artists.has(song.trackId))
		.slice(0, MAX_FACT_SONGS)
	if (songs.length < MIN_FACT_SONGS) return null

	const closeness = songs.map(() => ({ total: 0, weight: 0 }))
	let percentiles = 0
	let pairs = 0
	let twins: { trackIds: [string, string]; similarity: number } | null = null
	for (let i = 0; i < songs.length; i++) {
		for (let j = i + 1; j < songs.length; j++) {
			const [first, second] = [songs[i]!, songs[j]!]
			const similarity = index.similarity(first.trackId, second.trackId)!
			closeness[i]!.total += similarity * second.playCount
			closeness[i]!.weight += second.playCount
			closeness[j]!.total += similarity * first.playCount
			closeness[j]!.weight += first.playCount
			percentiles += index.percentile(similarity)
			pairs++
			const others = artists.get(second.trackId)!
			const shared = artists.get(first.trackId)!.some((artist) => others.includes(artist))
			if (!shared && similarity < SAME_SONG && similarity > (twins?.similarity ?? -1)) {
				twins = { trackIds: [first.trackId, second.trackId], similarity }
			}
		}
	}

	const ranked = songs
		.map((song, i) => ({ id: song.trackId, score: closeness[i]!.total / closeness[i]!.weight }))
		.sort((a, b) => b.score - a.score)
	const signatureId = ranked[0]!.id
	const ownArtists = artists.get(signatureId)!
	const found = index.nearest(signatureId, index.size).find((entry) =>
		unheardIds.has(entry.id)
		&& entry.similarity < SAME_SONG
		&& !artists.get(entry.id)?.some((artist) => ownArtists.includes(artist))
		// Another recording of a song already heard is no discovery.
		&& !songs.some((song) => index.similarity(entry.id, song.trackId)! >= SAME_SONG))

	const twinPercentile = twins ? index.percentile(twins.similarity) : 0
	return {
		songCount: songs.length,
		sameness: percentiles / pairs,
		signatureId,
		oddOneId: ranked.at(-1)!.id,
		twins: twins && twinPercentile >= NOTABLE ? { trackIds: twins.trackIds, percentile: twinPercentile } : null,
		discovery: found && found.percentile >= NOTABLE ? { trackId: found.id, percentile: found.percentile } : null,
	}
}
