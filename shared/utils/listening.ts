import type { DEVICE_TYPES, SOURCE_TYPES } from "./activity"

export const LISTENING_RANGES = ["7d", "30d", "all"] as const
export type ListeningRange = (typeof LISTENING_RANGES)[number]

export interface ListeningTotals {
	listenedSeconds: number
	playCount: number
	// Songs and artists first heard in the period.
	newSongs: number
	newArtists: number
}

export interface ListeningHabits {
	// Plays recorded before these were collected lack them, so each has its own total.
	sources: Array<{ type: (typeof SOURCE_TYPES)[number]; count: number }>
	devices: Array<{ type: (typeof DEVICE_TYPES)[number]; count: number }>
	finished: number
	skipped: number
	// Hour of the day with the most listening, in the listener's own time.
	favouriteHour: number | null
}
