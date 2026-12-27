import { Album } from "#server/models/album"
import { Track } from "#server/models/track"

export interface CatalogueTrack {
	id: string
	album: string
	genre: string
	artists: string[]
	durationInSeconds: number
}

export interface StationCatalogue {
	// Shared between requests, so copy before changing.
	tracks: ReadonlyMap<string, CatalogueTrack>
	albumArtists: ReadonlyMap<string, string[]>
}

// The station picks after nearly every song, too often to reload the whole catalogue.
const CACHE_DURATION_MS = 60_000
let cached: { load: Promise<StationCatalogue>; at: number } | null = null

export function invalidateStationCatalogue() {
	cached = null
}

async function loadCatalogue(): Promise<StationCatalogue> {
	const [tracks, albums] = await Promise.all([
		Track.find({ "verification.song": { $ne: "denied" } }).select("album artists durationInSeconds").lean<any[]>(),
		Album.find({ verification: { $ne: "denied" } }).select("genre artists").lean<any[]>(),
	])
	const albumsById = new Map(albums.map((album) => [String(album._id), album]))
	const catalogue = new Map<string, CatalogueTrack>()
	for (const track of tracks) {
		const album = String(track.album)
		if (!albumsById.has(album)) continue
		const id = String(track._id)
		catalogue.set(id, {
			id,
			album,
			genre: String(albumsById.get(album).genre),
			artists: (track.artists ?? []).map(String),
			durationInSeconds: track.durationInSeconds,
		})
	}
	return {
		tracks: catalogue,
		albumArtists: new Map(albums.map((album) => [String(album._id), (album.artists ?? []).map(String)])),
	}
}

export function getStationCatalogue() {
	if (cached && Date.now() - cached.at < CACHE_DURATION_MS) return cached.load
	const entry = { load: loadCatalogue(), at: Date.now() }
	cached = entry
	entry.load.catch(() => {
		if (cached === entry) cached = null
	})
	return entry.load
}
