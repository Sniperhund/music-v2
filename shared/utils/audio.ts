// Audio intelligence: the model's identity and the station's settings, shared with the admin pages.

export const AUDIO_MODEL_REPO = "Xenova/larger_clap_music_and_speech"
export const AUDIO_MODEL_REVISION = "e9fd5ac1dbf3280936a7fc3ec8a020453ff184db"
export const AUDIO_SAMPLE_RATE = 48_000
export const AUDIO_WINDOW_SECONDS = 10
export const AUDIO_DIMENSIONS = 512
// Change the last part whenever preprocessing or aggregation changes, so tracks are analysed again.
export const AUDIO_MODEL_VERSION = `clap-music-speech@${AUDIO_MODEL_REVISION.slice(0, 8)}/w${AUDIO_WINDOW_SECONDS}/mean-unit/1`

export const AUDIO_MODES = ["off", "compare", "on"] as const
export type AudioMode = (typeof AUDIO_MODES)[number]

export interface AudioSettings {
	mode: AudioMode
	// Share of picks that use audio in compare mode.
	compareShare: number
	// The most audio can multiply a song's chance by; it can divide it by as much.
	influence: number
	// The most favourites a song is compared with.
	maxReferences: number
	// Fewer favourites than this and audio is left out.
	minReferences: number
	// Cosine from which two recordings count as nearly the same.
	nearDuplicate: number
	// Chance multiplier for a song nearly the same as one just played or queued.
	repetitionFactor: number
	// Early skips of one song before songs like it are held back.
	negativeSkips: number
	// How alike (share of catalogue pairs below it) a song must be to a disliked one to be held back.
	negativeFrom: number
}

export type AccountOverride = { userId: string; mode: AudioMode }

export const AUDIO_DEFAULTS: AudioSettings = {
	mode: "compare",
	compareShare: 0.5,
	influence: 2,
	maxReferences: 3,
	minReferences: 3,
	nearDuplicate: 0.95,
	repetitionFactor: 0.5,
	negativeSkips: 2,
	negativeFrom: 0.9,
}

export const AUDIO_LIMITS: Record<Exclude<keyof AudioSettings, "mode">, { min: number; max: number; integer?: boolean; label: string; help: string }> = {
	compareShare: { min: 0, max: 1, label: "Compare share", help: "Share of picks using audio in compare mode." },
	influence: { min: 1, max: 4, label: "Influence", help: "2 means a song's chance is multiplied by 0.5 to 2. 1 means no effect." },
	maxReferences: { min: 1, max: 10, integer: true, label: "Most favourites compared", help: "The closest favourites a song is scored against." },
	minReferences: { min: 1, max: 20, integer: true, label: "Favourites needed", help: "With fewer, audio is left out." },
	nearDuplicate: { min: 0.8, max: 1, label: "Near-identical similarity", help: "Cosine from which recordings count as nearly the same." },
	repetitionFactor: { min: 0.05, max: 1, label: "Repetition factor", help: "Chance multiplier for a song nearly the same as a recent one." },
	negativeSkips: { min: 2, max: 10, integer: true, label: "Skips that count", help: "Early skips of a song before similar songs are held back." },
	negativeFrom: { min: 0.5, max: 0.99, label: "Disliked closeness", help: "Only songs closer to a disliked one than this share of song pairs." },
}
