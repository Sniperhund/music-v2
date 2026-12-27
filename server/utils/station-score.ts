import type { ListenContext } from "#shared/utils/activity"

// How much each signal says about taste, in units of one ordinary finished play.
const WEIGHTS = {
	earlySkip: -1.5,
	lateSkip: -0.25,
	liked: 4,
	saved: 3,
	unsave: -2,
	playlistAdd: 2,
	playlistRemove: -1,
	queued: 1.5,
	searchClick: 1,
	// Answered "It's okay" when asked about a song.
	okay: 0.5,
	// Per disliked song, against its artists only; the song itself is never picked.
	dislikedArtist: -1.5,
	// Multipliers for how a play came about. Plays recorded without context count as 1.
	chosen: 1.5,
	autoplayed: 0.7,
	fromStation: 0.4,
	fromParty: 0.1,
	// How much of a song's negative score its artists inherit.
	negativeArtistShare: 0.3,
}
const HALF_LIFE_MS = 30 * 24 * 60 * 60 * 1000
// A song offered this often without being played starts to drop back.
const IGNORED_AFTER_OFFERS = 2

export interface ScoredTrack {
	artists: string[]
	genre: string
}

export interface Play {
	trackId: string
	at: Date
	listenedSeconds: number
	durationSeconds: number
	completed: boolean
	source?: ListenContext["source"]
	intent?: ListenContext["intent"]
	endReason?: ListenContext["endReason"]
}

export type Action = { at: Date } & (
	| ({ type: "skip"; trackId: string } & Pick<ListenContext, "source" | "endReason">)
	| { type: "unsave" | "playlist-add" | "playlist-remove" | "queued" | "search-click" | "okay"; trackId: string }
	// A searched artist or album.
	| { type: "search-artists"; artistIds: string[] }
)

const clamp = (value: number, minimum: number, maximum: number) => Math.min(maximum, Math.max(minimum, value))

const playValue = (play: Play) => {
	const skipped = play.endReason === "skipped" || play.endReason === "previous"
	const value = play.completed
		? 1
		: skipped
			? WEIGHTS.lateSkip
			: clamp(play.listenedSeconds / play.durationSeconds, 0, 1)
	if (play.source?.type === "party") return value * WEIGHTS.fromParty
	// Skipping counts in full however the song started.
	if (value < 0) return value
	if (play.source?.type === "station") return value * WEIGHTS.fromStation
	if (play.intent === "direct" || play.intent === "previous") return value * WEIGHTS.chosen
	if (play.intent) return value * WEIGHTS.autoplayed
	return value
}

const actionValue = (action: Exclude<Action, { type: "search-artists" }>) => {
	switch (action.type) {
		case "skip":
			// Starting something else or closing the page says nothing about the song.
			if (action.endReason && action.endReason !== "skipped") return 0
			return WEIGHTS.earlySkip * (action.source?.type === "party" ? WEIGHTS.fromParty : 1)
		case "unsave": return WEIGHTS.unsave
		case "playlist-add": return WEIGHTS.playlistAdd
		case "playlist-remove": return WEIGHTS.playlistRemove
		case "queued": return WEIGHTS.queued
		case "search-click": return WEIGHTS.searchClick
		case "okay": return WEIGHTS.okay
	}
}

const addWeight = (weights: Map<string, number>, key: string, weight: number) =>
	weights.set(key, (weights.get(key) ?? 0) + weight)

/** Turns a user's behaviour into a score per song, artist and genre. Newer behaviour counts more. */
export function scoreTaste({ library, plays, actions, savedIds, likedIds, dislikedIds, now }: {
	library: Map<string, ScoredTrack>
	plays: Play[]
	actions: Action[]
	savedIds: Set<string>
	likedIds: Set<string>
	dislikedIds: Set<string>
	now: number
}) {
	const tracks = new Map<string, number>()
	const artists = new Map<string, number>()
	const genres = new Map<string, number>()
	const decay = (at: Date) => 0.5 ** (Math.max(0, now - at.getTime()) / HALF_LIFE_MS)

	const add = (trackId: string, value: number) => {
		const track = library.get(trackId)
		if (!track) return
		addWeight(tracks, trackId, value)
		const shared = value < 0 ? value * WEIGHTS.negativeArtistShare : value
		for (const artist of track.artists) addWeight(artists, artist, shared)
		addWeight(genres, track.genre, shared)
	}

	for (const play of plays) add(play.trackId, playValue(play) * decay(play.at))
	for (const action of actions) {
		if (action.type === "search-artists") {
			for (const artist of action.artistIds) addWeight(artists, artist, WEIGHTS.searchClick * decay(action.at))
		} else add(action.trackId, actionValue(action) * decay(action.at))
	}
	// Saving and liking stand for as long as the mark does.
	for (const id of savedIds) add(id, WEIGHTS.saved)
	for (const id of likedIds) add(id, WEIGHTS.liked)
	for (const id of dislikedIds) {
		for (const artist of library.get(id)?.artists ?? []) addWeight(artists, artist, WEIGHTS.dislikedArtist)
	}

	return { tracks, artists, genres }
}

/** Chance multiplier for a song: about half after one early skip, never quite zero. */
export const trackMultiplier = (score: number) => 2 ** clamp(score / 1.5, -3, 1.5)

/** Chance multiplier for a song by an artist the user has mostly turned away from. */
export const artistPenalty = (score: number) => 2 ** clamp(score, -3, 0)

/** Chance multiplier for a song recently offered `offers` times and never played. */
export const ignoredMultiplier = (offers: number) => 0.5 ** Math.max(0, offers - IGNORED_AFTER_OFFERS + 1)
