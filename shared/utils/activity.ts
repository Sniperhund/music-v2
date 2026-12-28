export const SOURCE_TYPES = ["album", "artist", "playlist", "library", "search", "replay", "recently-played", "station", "handoff", "party", "other"] as const
export const PLAY_INTENTS = ["direct", "next", "previous", "autoplay"] as const
export const END_REASONS = ["finished", "skipped", "previous", "replaced", "unfinished"] as const
export const DEVICE_TYPES = ["phone", "desktop", "tv"] as const
export const EXPOSURE_SURFACES = ["station", "home-new-albums"] as const
// Activity types the client may post. The others are written by the endpoints that make the change.
export const CLIENT_ACTIVITY_TYPES = ["skip", "queue-next", "queue-add", "search-click", "search-miss", "exposure", "rating-okay"] as const
export const SERVER_ACTIVITY_TYPES = ["save", "unsave", "playlist-add", "playlist-remove", "dislike", "undislike", "like", "unlike", "rating-asked"] as const
export const SEARCH_RESULT_TYPES = ["track", "album", "artist"] as const
export const RECOMMENDATION_EVENTS = ["queued", "started", "discarded"] as const
// Less than this share heard is not a finished listen, e.g. after seeking to the end.
export const HEARD_FULLY_SHARE = 0.9

export interface PlaySource {
	type: (typeof SOURCE_TYPES)[number]
	// An album, artist or playlist ID, or a replay period.
	id?: string
}

export interface ListenContext {
	source?: PlaySource
	intent?: (typeof PLAY_INTENTS)[number]
	endReason?: (typeof END_REASONS)[number]
	shuffle?: boolean
	repeat?: boolean
	// Minutes ahead of UTC.
	utcOffsetMinutes?: number
	device?: (typeof DEVICE_TYPES)[number]
}
