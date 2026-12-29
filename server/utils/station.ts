import { getAudioIndex } from "#server/utils/audio/index-cache"
import { createAudioScorer, type AudioExplanation, type AudioScorer } from "#server/utils/audio/scoring"
import { getAudioSettings } from "#server/utils/audio/settings"
import { PlaybackEvent } from "#server/models/playback-event"
import { Playlist } from "#server/models/playlist"
import { Recommendation } from "#server/models/recommendation"
import { User } from "#server/models/user"
import { UserActivity } from "#server/models/user-activity"
import { getStationCatalogue, type CatalogueTrack as Candidate } from "#server/utils/station-catalogue"
import { artistPenalty, ignoredMultiplier, scoreTaste, trackMultiplier, type Action, type Play } from "#server/utils/station-score"
import { AUDIO_MODEL_VERSION, type AudioMode, type AudioSettings } from "#shared/utils/audio"

const TASTE_WINDOW_MS = 90 * 24 * 60 * 60 * 1000
const RECENTLY_PLAYED_MS = 24 * 60 * 60 * 1000
// How long a song offered but not listened to stays held back.
const OFFER_WINDOW_MS = 14 * 24 * 60 * 60 * 1000
const SAVED_SHARE = 0.15
const FAMILIAR_SHARE = 0.6
// Songs never played, skipped or saved.
const UNTRIED_SHARE = 0.12
const TOP_GENRE_COUNT = 3
// Below this many candidates, recently queued tracks are allowed again.
const MIN_CANDIDATES = 5

const ACTIVITY_TYPES = ["skip", "unsave", "playlist-add", "playlist-remove", "queue-next", "queue-add", "search-click", "rating-okay"]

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

// How a pick came about, stored with its recommendation.
export interface PickContext {
	slot: "saved" | "untried" | "familiar" | "fallback" | "fill-fresh" | "fill-any"
	// The existing algorithm's own numbers.
	score: {
		taste: number
		trackMultiplier: number
		artistPenalty: number
		ignoredMultiplier: number
		chance: number
		baseWeight: number
	}
	finalWeight: number
	// The song's share of its pool's weight: how likely it was to be drawn first.
	poolShare: number
	poolSize: number
	experiment: { mode: AudioMode; override: boolean; arm: "audio" | "control" | null; configVersion: number }
	audio: AudioExplanation & { model: string; applied: boolean; referenceCount: number; error?: string }
}

export interface StationPick {
	id: string
	context: PickContext
}

async function loadAudioSetup(userId: unknown) {
	try {
		const { settings, overrides, version } = await getAudioSettings()
		const override = overrides.find((entry) => entry.userId === String(userId))
		const mode = override?.mode ?? settings.mode
		return { settings, mode, override: Boolean(override), version, index: mode === "off" ? null : await getAudioIndex() }
	} catch (error) {
		// Audio is an addition: without it the station works as before.
		console.error("Station audio scoring is unavailable", error)
		return { settings: null, mode: "off" as AudioMode, override: false, version: 0, index: null, error: String(error) }
	}
}

/** Picks the next tracks for a user's station. `exclude` is ordered, newest last. */
export async function pickStationTracks(
	userId: unknown,
	exclude: string[],
	limit: number,
): Promise<StationPick[]> {
	const now = Date.now()
	const since = new Date(now - TASTE_WINDOW_MS)
	const [user, events, activities, exposures, offers, playedIds, skippedIds, playlistIds, catalogue, audioSetup] = await Promise.all([
		User.findById(userId).select("savedTracks likedTracks dislikedTracks").lean<{ savedTracks?: unknown[]; likedTracks?: unknown[]; dislikedTracks?: unknown[] }>(),
		PlaybackEvent.find({ userId, startedAt: { $gte: since } })
			.select("trackId startedAt listenedSeconds completed source intent endReason")
			.lean<any[]>(),
		UserActivity.find({ userId, type: { $in: ACTIVITY_TYPES }, at: { $gte: since } }).lean<any[]>(),
		UserActivity.find({ userId, type: "exposure", surface: "station", at: { $gte: new Date(now - OFFER_WINDOW_MS) } })
			.select("itemIds")
			.lean<{ itemIds?: unknown[] }[]>(),
		// A pick that never started did not reach the listener, so it is not held against the song.
		Recommendation.find({ userId, selectedAt: { $gte: new Date(now - OFFER_WINDOW_MS) }, startedAt: { $ne: null } })
			.select("trackId")
			.lean<{ trackId: unknown }[]>(),
		PlaybackEvent.distinct("trackId", { userId }),
		UserActivity.distinct("trackId", { userId, type: "skip" }),
		Playlist.distinct("_id", { owner: userId }),
		getStationCatalogue(),
		loadAudioSetup(userId),
	])

	// A copy, as disliked songs are removed below.
	const library = new Map(catalogue.tracks)

	const plays: Play[] = events.map((event) => ({
		...event,
		trackId: String(event.trackId),
		at: event.startedAt,
		durationSeconds: library.get(String(event.trackId))?.durationInSeconds || event.listenedSeconds,
	}))
	const ownPlaylists = new Set(playlistIds.map(String))
	const actions = activities.flatMap((activity): Action[] => {
		const { at, type, source, endReason } = activity
		if (type === "search-click" && activity.resultType !== "track") {
			const artistIds = activity.resultType === "artist"
				? [String(activity.resultId)]
				: catalogue.albumArtists.get(String(activity.resultId)) ?? []
			return [{ type: "search-artists", at, artistIds }]
		}
		// Deleting a whole playlist does not mean its songs are unwanted.
		if (type === "playlist-remove" && !ownPlaylists.has(String(activity.playlistId))) return []
		const trackId = String(type === "search-click" ? activity.resultId : activity.trackId)
		if (type === "queue-next" || type === "queue-add") return [{ type: "queued", at, trackId }]
		if (type === "rating-okay") return [{ type: "okay", at, trackId }]
		return [{ type, at, trackId, source, endReason }]
	})

	const savedIds = new Set((user?.savedTracks ?? []).map(String))
	const dislikedIds = new Set((user?.dislikedTracks ?? []).map(String))
	const likedIds = new Set((user?.likedTracks ?? []).map(String))
	const taste = scoreTaste({ library, plays, actions, savedIds, likedIds, dislikedIds, now })

	// Removed only now, so that dislikes can still count against their artists.
	for (const id of dislikedIds) library.delete(id)

	const excluded = new Set(exclude)
	const recentlyPlayed = new Set(
		[...plays, ...actions.filter((action) => action.type === "skip")]
			.filter((entry) => entry.at.getTime() > now - RECENTLY_PLAYED_MS)
			.map((entry) => "trackId" in entry ? entry.trackId : ""),
	)
	const all = [...library.values()]
	const unqueued = all.filter((track) => !excluded.has(track.id))
	// The current song comes last in `exclude` and is never picked again straight away.
	const candidates = unqueued.length >= MIN_CANDIDATES ? unqueued : all.filter((track) => track.id !== exclude.at(-1))
	const unheard = candidates.filter((track) => !recentlyPlayed.has(track.id))
	// Avoids the same artist twice in a row, where possible.
	const previousArtists = library.get(exclude.at(-1) ?? "")?.artists ?? []
	const varied = unheard.filter((track) => !track.artists.some((artist) => previousArtists.includes(artist)))
	const fresh = varied.length ? varied : unheard

	const artistTrackCounts = new Map<string, number>()
	for (const track of all) for (const artist of track.artists) addWeight(artistTrackCounts, artist, 1)

	const tried = new Set([...playedIds.map(String), ...skippedIds.map(String), ...savedIds, ...likedIds])
	const triedArtists = new Set([...tried].flatMap((id) => library.get(id)?.artists ?? []))
	const offerCounts = new Map<string, number>()
	// Exposures from before recommendations were tracked. They cannot say what was heard, and age out.
	for (const exposure of exposures) for (const id of exposure.itemIds ?? []) addWeight(offerCounts, String(id), 1)
	for (const offer of offers) addWeight(offerCounts, String(offer.trackId), 1)

	// What holds a song back, whichever way it is picked.
	const chance = (track: Candidate) =>
		trackMultiplier(taste.tracks.get(track.id) ?? 0) *
		Math.min(1, ...track.artists.map((artist) => artistPenalty(taste.artists.get(artist) ?? 0))) *
		(tried.has(track.id) ? 1 : ignoredMultiplier(offerCounts.get(track.id) ?? 0))

	// Divided by catalogue size so an artist with many tracks does not dominate.
	const artistAffinity = (track: Candidate) =>
		Math.max(0, ...track.artists.map((artist) => (taste.artists.get(artist) ?? 0) / artistTrackCounts.get(artist)!))
	const familiarWeight = (track: Candidate) => artistAffinity(track) * chance(track)
	const topGenres = new Set(
		[...taste.genres].filter(([, score]) => score > 0).sort((a, b) => b[1] - a[1]).slice(0, TOP_GENRE_COUNT).map(([genre]) => genre),
	)
	const genreWeight = (track: Candidate) => Math.max(0, taste.genres.get(track.genre) ?? 0) * chance(track)
	// Leans towards new artists in genres the user already likes.
	const untriedWeight = (track: Candidate) =>
		chance(track) *
		(topGenres.has(track.genre) ? 2 : 1) *
		(track.artists.some((artist) => triedArtists.has(artist)) ? 1 : 2)

	// Audio only changes the chances of untried and fallback picks; favourites and saved songs stay as they were.
	const { mode, settings, index } = audioSetup
	const arm = mode === "on" ? "audio" : mode === "compare" ? (Math.random() < settings!.compareShare ? "audio" : "control") : null
	let scorer: AudioScorer | null = null
	let audioError = "error" in audioSetup ? audioSetup.error : undefined
	if (index && settings) {
		try {
			const skipCounts = new Map<string, number>()
			for (const action of actions) {
				// Only leaving a song early with "next" is a skip against it.
				if (action.type !== "skip" || (action.endReason && action.endReason !== "skipped") || action.source?.type === "party") continue
				addWeight(skipCounts, action.trackId, 1)
			}
			scorer = createAudioScorer({
				index,
				settings: settings as AudioSettings,
				tasteScores: taste.tracks,
				dislikedIds,
				skipCounts,
				candidateIds: all.map((track) => track.id),
				recentIds: new Set([...recentlyPlayed, ...exclude]),
			})
		} catch (error) {
			console.error("Station audio scoring failed", error)
			audioError = String(error)
		}
	}
	const explanations = new Map<string, AudioExplanation>()
	const explain = (track: Candidate) => {
		let explanation = explanations.get(track.id)
		if (!explanation) explanations.set(track.id, (explanation = scorer?.explain(track.id) ?? { available: false, multiplier: 1 }))
		return explanation
	}
	const heard = (weight: (track: Candidate) => number) =>
		arm === "audio" ? (track: Candidate) => weight(track) * explain(track).multiplier : weight

	const picked = new Map<string, Candidate>()
	const contexts = new Map<string, PickContext>()
	const take = (slot: PickContext["slot"], pool: Candidate[], count: number, baseWeight: (track: Candidate) => number) => {
		const available = pool.filter((track) => !picked.has(track.id))
		const useAudio = slot !== "saved" && slot !== "familiar"
		const weight = useAudio ? heard(baseWeight) : baseWeight
		const chosen = weightedOrder(available, weight).slice(0, Math.max(0, count))
		if (!chosen.length) return
		const total = available.reduce((sum, track) => sum + weight(track), 0)
		for (const track of chosen) {
			picked.set(track.id, track)
			const audio = explain(track)
			contexts.set(track.id, {
				slot,
				score: {
					taste: taste.tracks.get(track.id) ?? 0,
					trackMultiplier: trackMultiplier(taste.tracks.get(track.id) ?? 0),
					artistPenalty: Math.min(1, ...track.artists.map((artist) => artistPenalty(taste.artists.get(artist) ?? 0))),
					ignoredMultiplier: tried.has(track.id) ? 1 : ignoredMultiplier(offerCounts.get(track.id) ?? 0),
					chance: chance(track),
					baseWeight: baseWeight(track),
				},
				finalWeight: weight(track),
				poolShare: total > 0 ? weight(track) / total : 0,
				poolSize: available.length,
				experiment: { mode, override: audioSetup.override, arm, configVersion: audioSetup.version },
				audio: {
					...audio,
					model: AUDIO_MODEL_VERSION,
					applied: useAudio && arm === "audio" && audio.multiplier !== 1,
					referenceCount: scorer?.referenceCount ?? 0,
					...(audioError ? { error: audioError } : {}),
				},
			})
		}
	}

	// Each place is drawn by chance, so the shares hold even when picking one song at a time.
	const slots = { saved: 0, untried: 0, familiar: 0 }
	for (let i = 0; i < limit; i++) {
		const draw = Math.random()
		if (draw < SAVED_SHARE) slots.saved++
		else if (draw < SAVED_SHARE + UNTRIED_SHARE) slots.untried++
		else if (draw < SAVED_SHARE + UNTRIED_SHARE + FAMILIAR_SHARE) slots.familiar++
	}
	take("saved", fresh.filter((track) => savedIds.has(track.id) || likedIds.has(track.id)), slots.saved, chance)
	take("untried", fresh.filter((track) => !tried.has(track.id)), slots.untried, untriedWeight)
	take("familiar", fresh.filter((track) => tried.has(track.id) && familiarWeight(track) > 0), slots.familiar, familiarWeight)
	take(
		"fallback",
		fresh.filter((track) => familiarWeight(track) > 0 || topGenres.has(track.genre)),
		limit - picked.size,
		(track) => familiarWeight(track) || genreWeight(track),
	)
	// Fill any shortfall: fresh tracks first, then ones played in the last day.
	take("fill-fresh", fresh, limit - picked.size, chance)
	take("fill-any", candidates, limit - picked.size, chance)

	return spreadArtists(weightedOrder([...picked.values()], () => 1), previousArtists)
		.map((track) => ({ id: track.id, context: contexts.get(track.id)! }))
}
