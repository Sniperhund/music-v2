// What of a song was actually heard: total time, and which parts, so a repeat is not new coverage.

export type Interval = [start: number, end: number]

// A play replayed more often than this is not measured further.
export const MAX_REPEATS = 10
// The most separate parts carried to another device.
export const MAX_INTERVALS = 50
// Slack for coarse clocks. A step longer than the time that passed, plus this, is a jump.
const TOLERANCE_SECONDS = 1

/** Adds a heard stretch to a sorted list of separate ones. */
export function addInterval(intervals: readonly Interval[], start: number, end: number): Interval[] {
	if (!(end > start)) return [...intervals]
	const result: Interval[] = []
	let [from, to] = [start, end]
	for (const [a, b] of intervals) {
		// Touching stretches are one, despite rounding.
		if (b < from - 0.05 || a > to + 0.05) result.push([a, b])
		else [from, to] = [Math.min(from, a), Math.max(to, b)]
	}
	result.push([from, to])
	return result.sort((a, b) => a[0] - b[0])
}

export const coveredSeconds = (intervals: readonly Interval[]) => intervals.reduce((sum, [a, b]) => sum + b - a, 0)

/** Keeps only well-formed stretches, merged. */
export function parseIntervals(value: unknown): Interval[] {
	if (!Array.isArray(value)) return []
	return value.slice(0, MAX_INTERVALS).reduce<Interval[]>((result, entry) => {
		const [start, end] = Array.isArray(entry) ? entry : []
		return typeof start === "number" && typeof end === "number" && Number.isFinite(end) && start >= 0 ? addInterval(result, start, end) : result
	}, [])
}

export interface Meter {
	// Total seconds heard, repeats included.
	seconds: number
	heard: Interval[]
	// Where playback was last seen, or null after a jump.
	anchor: { position: number; at: number } | null
}

export const createMeter = (seconds = 0, heard: Interval[] = []): Meter => ({ seconds, heard, anchor: null })

/**
 * Counts the stretch played since the last call. It goes by how much real time passed, so a timer
 * slowed down in a background tab loses nothing, while a seek is not counted.
 */
export function measure(meter: Meter, position: number, now: number, rate = 1) {
	const { anchor } = meter
	meter.anchor = { position, at: now }
	if (!anchor) return
	const step = position - anchor.position
	if (step <= 0 || step > ((now - anchor.at) / 1000) * rate + TOLERANCE_SECONDS) return
	meter.seconds += step
	meter.heard = addInterval(meter.heard, anchor.position, position)
}
