import { Album } from "#server/models/album"
import { PlaybackEvent } from "#server/models/playback-event"
import { Track } from "#server/models/track"
import { User } from "#server/models/user"

const TASTE_WINDOW_MS = 90 * 24 * 60 * 60 * 1000
const RECENTLY_PLAYED_MS = 24 * 60 * 60 * 1000
const SAVED_SHARE = 0.15
const FAMILIAR_SHARE = 0.6
// A saved track counts towards its artist and genre like this much listening.
const SAVED_TRACK_SECONDS = 600
const TOP_GENRE_COUNT = 3
// Below this many candidates, recently queued tracks are allowed again.
const MIN_CANDIDATES = 5

interface Candidate {
	id: string
	album: string
	artists: string[]
}

const addWeight = (weights: Map<string, number>, key: string, weight: number) =>
	weights.set(key, (weights.get(key) ?? 0) + weight)

// Weighted sampling without replacement (Efraimidis-Spirakis).
const weightedOrder = (tracks: Candidate[], weight: (track: Candidate) => number) =>
	tracks
		.map((track) => ({ track, key: Math.random() ** (1 / weight(track)) }))
		.sort((a, b) => b.key - a.key)
		.map((entry) => entry.track)

// Reorders so neighbouring tracks do not share an artist, where possible.
const spreadArtists = (tracks: Candidate[], previousArtists: string[]) => {
	const remaining = [...tracks]
	const result: Candidate[] = []
	let previous = previousArtists
	while (remaining.length) {
		const index = remaining.findIndex((track) => !track.artists.some((artist) => previous.includes(artist)))
		const [track] = remaining.splice(Math.max(0, index), 1)
		result.push(track!)
		previous = track!.artists
	}
	return result
}

/** Picks the next track ids for a user's station. `exclude` is ordered, newest last. */
export async function pickStationTrackIds(
	userId: unknown,
	exclude: string[],
	limit: number,
) {
	const [user, events, tracks, albums] = await Promise.all([
		User.findById(userId).select("savedTracks dislikedTracks").lean<{ savedTracks?: unknown[]; dislikedTracks?: unknown[] }>(),
		PlaybackEvent.aggregate<{ _id: unknown; listenedSeconds: number; lastPlayedAt: Date }>([
			{ $match: { userId, startedAt: { $gte: new Date(Date.now() - TASTE_WINDOW_MS) } } },
			{ $group: { _id: "$trackId", listenedSeconds: { $sum: "$listenedSeconds" }, lastPlayedAt: { $max: "$startedAt" } } },
		]),
		Track.find({ "verification.song": { $ne: "denied" } }).select("album artists").lean<any[]>(),
		Album.find({ verification: { $ne: "denied" } }).select("genre").lean<any[]>(),
	])

	const albumGenres = new Map<string, string>(albums.map((album) => [String(album._id), String(album.genre)]))
	const library = new Map<string, Candidate>()
	for (const track of tracks) {
		const album = String(track.album)
		if (!albumGenres.has(album)) continue
		const id = String(track._id)
		library.set(id, { id, album, artists: (track.artists ?? []).map(String) })
	}

	const savedIds = new Set((user?.savedTracks ?? []).map(String))
	const artistWeights = new Map<string, number>()
	const genreWeights = new Map<string, number>()
	const addTaste = (trackId: string, seconds: number) => {
		const track = library.get(trackId)
		if (!track) return
		for (const artist of track.artists) addWeight(artistWeights, artist, seconds)
		addWeight(genreWeights, albumGenres.get(track.album)!, seconds)
	}
	for (const event of events) addTaste(String(event._id), event.listenedSeconds)
	for (const id of savedIds) addTaste(id, SAVED_TRACK_SECONDS)

	// Removed only now, so a dislike does not change the taste weights above.
	for (const id of user?.dislikedTracks ?? []) library.delete(String(id))

	const excluded = new Set(exclude)
	const recentlyPlayed = new Set(
		events
			.filter((event) => event.lastPlayedAt.getTime() > Date.now() - RECENTLY_PLAYED_MS)
			.map((event) => String(event._id)),
	)
	const all = [...library.values()]
	const unqueued = all.filter((track) => !excluded.has(track.id))
	const candidates = unqueued.length >= MIN_CANDIDATES ? unqueued : all
	const fresh = candidates.filter((track) => !recentlyPlayed.has(track.id))

	const artistTrackCounts = new Map<string, number>()
	for (const track of all) for (const artist of track.artists) addWeight(artistTrackCounts, artist, 1)
	// Divided by catalogue size so an artist with many tracks does not dominate.
	const familiarWeight = (track: Candidate) =>
		Math.max(0, ...track.artists.map((artist) => (artistWeights.get(artist) ?? 0) / artistTrackCounts.get(artist)!))
	const topGenres = new Set(
		[...genreWeights].sort((a, b) => b[1] - a[1]).slice(0, TOP_GENRE_COUNT).map(([genre]) => genre),
	)
	const genreWeight = (track: Candidate) => genreWeights.get(albumGenres.get(track.album)!) ?? 0

	const picked = new Map<string, Candidate>()
	const take = (pool: Candidate[], count: number, weight: (track: Candidate) => number) => {
		const available = pool.filter((track) => !picked.has(track.id))
		for (const track of weightedOrder(available, weight).slice(0, Math.max(0, count))) picked.set(track.id, track)
	}

	const savedCount = Math.round(limit * SAVED_SHARE)
	take(fresh.filter((track) => savedIds.has(track.id)), savedCount, () => 1)
	take(fresh.filter((track) => familiarWeight(track) > 0), Math.round(limit * FAMILIAR_SHARE), familiarWeight)
	take(
		fresh.filter((track) => familiarWeight(track) === 0 && topGenres.has(albumGenres.get(track.album)!)),
		limit - picked.size,
		genreWeight,
	)
	// Fill any shortfall: fresh tracks first, then ones played in the last day.
	take(fresh, limit - picked.size, () => 1)
	take(candidates, limit - picked.size, () => 1)

	const previousArtists = library.get(exclude.at(-1) ?? "")?.artists ?? []
	return spreadArtists(weightedOrder([...picked.values()], () => 1), previousArtists).map((track) => track.id)
}
