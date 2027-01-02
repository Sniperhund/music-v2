import type { ListeningHabits, ListeningRange, ListeningTotals } from "#shared/utils/listening"

export interface ListenedPlay {
	trackId: string
	startedAt: Date
	listenedSeconds: number
	completed?: boolean
	coveredSeconds?: number
	utcOffsetMinutes?: number
	source?: { type: ListeningHabits["sources"][number]["type"] }
	device?: ListeningHabits["devices"][number]["type"]
	endReason?: string
}

export interface SkippedPlay {
	at: Date
	endReason?: string
	utcOffsetMinutes?: number
}

interface SummaryInput {
	// Every counted play of the user, oldest first: "new" needs the whole history.
	plays: ListenedPlay[]
	skips: SkippedPlay[]
	// Only songs that still exist, so deleted ones never reach the top lists.
	artistsByTrack: Map<string, string[]>
	range: ListeningRange
	now: Date
	// The listener's current offset, for plays that did not record their own.
	utcOffsetMinutes: number
}

const DAY_MS = 86_400_000
const TOP_COUNT = 5
const RANGE_DAYS = { "7d": 7, "30d": 30 } as const

const tally = <T>(values: T[]) => {
	const counts = new Map<T, number>()
	for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1)
	return [...counts].sort((a, b) => b[1] - a[1])
}

export function summarizeListening({ plays, skips, artistsByTrack, range, now, utcOffsetMinutes }: SummaryInput) {
	const localTime = (date: Date, offset = utcOffsetMinutes) => new Date(date.getTime() + offset * 60_000)
	const dayOf = (date: Date, offset?: number) => Math.floor(localTime(date, offset).getTime() / DAY_MS)
	const today = dayOf(now)
	const length = range === "all" ? null : RANGE_DAYS[range]
	const firstDay = length === null ? -Infinity : today - length + 1

	const firstTrackDay = new Map<string, number>()
	const firstArtistDay = new Map<string, number>()
	const current: ListenedPlay[] = []
	const previous: ListenedPlay[] = []
	for (const play of plays) {
		const day = dayOf(play.startedAt, play.utcOffsetMinutes)
		if (!firstTrackDay.has(play.trackId)) firstTrackDay.set(play.trackId, day)
		for (const artist of artistsByTrack.get(play.trackId) ?? []) {
			if (!firstArtistDay.has(artist)) firstArtistDay.set(artist, day)
		}
		if (day >= firstDay) current.push(play)
		else if (length !== null && day >= firstDay - length) previous.push(play)
	}

	const totalsFor = (list: ListenedPlay[], from: number, to: number): ListeningTotals => {
		const isNew = (day: number) => day >= from && day <= to
		return {
			listenedSeconds: list.reduce((sum, play) => sum + play.listenedSeconds, 0),
			playCount: list.length,
			newSongs: [...firstTrackDay.values()].filter(isNew).length,
			newArtists: [...firstArtistDay.values()].filter(isNew).length,
		}
	}

	// Days for a fixed period, months for all time. Empty ones are kept so gaps show.
	const keyOf = (date: Date, offset?: number) => localTime(date, offset).toISOString().slice(0, length === null ? 7 : 10)
	const buckets = new Map<string, number>()
	if (length !== null) {
		for (let day = firstDay; day <= today; day++) buckets.set(new Date(day * DAY_MS).toISOString().slice(0, 10), 0)
	} else if (plays[0]) {
		const start = localTime(plays[0].startedAt, plays[0].utcOffsetMinutes)
		const month = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), 1))
		while (month.toISOString().slice(0, 7) <= keyOf(now)) {
			buckets.set(month.toISOString().slice(0, 7), 0)
			month.setUTCMonth(month.getUTCMonth() + 1)
		}
	}
	for (const play of current) {
		const key = keyOf(play.startedAt, play.utcOffsetMinutes)
		if (buckets.has(key)) buckets.set(key, buckets.get(key)! + play.listenedSeconds)
	}

	// Ranked by plays, then by time listened.
	const top = (idsOf: (play: ListenedPlay) => string[]) => {
		const entries = new Map<string, { id: string; playCount: number; listenedSeconds: number }>()
		for (const play of current) {
			for (const id of idsOf(play)) {
				const entry = entries.get(id) ?? { id, playCount: 0, listenedSeconds: 0 }
				entry.playCount++
				entry.listenedSeconds += play.listenedSeconds
				entries.set(id, entry)
			}
		}
		return [...entries.values()]
			.sort((a, b) => b.playCount - a.playCount || b.listenedSeconds - a.listenedSeconds)
			.slice(0, TOP_COUNT)
	}

	const hours = new Map<number, number>()
	for (const play of current) {
		const hour = localTime(play.startedAt, play.utcOffsetMinutes).getUTCHours()
		hours.set(hour, (hours.get(hour) ?? 0) + play.listenedSeconds)
	}

	// Skips too early to count as a play are only in the activity log.
	const earlySkips = skips.filter((skip) => skip.endReason === "skipped" && dayOf(skip.at, skip.utcOffsetMinutes) >= firstDay)
	const habits: ListeningHabits = {
		sources: tally(current.flatMap((play) => (play.source ? [play.source.type] : []))).map(([type, count]) => ({ type, count })),
		devices: tally(current.flatMap((play) => (play.device ? [play.device] : []))).map(([type, count]) => ({ type, count })),
		finished: current.filter((play) => play.completed || (play.coveredSeconds === undefined && play.endReason === "finished")).length,
		skipped: current.filter((play) => !play.completed && play.endReason === "skipped").length + earlySkips.length,
		favouriteHour: [...hours].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null,
	}

	const last = plays.at(-1)
	return {
		totals: totalsFor(current, firstDay, today),
		previous: length === null ? null : totalsFor(previous, firstDay - length, firstDay - 1),
		timeline: [...buckets].map(([key, listenedSeconds]) => ({ key, listenedSeconds })),
		topTracks: top((play) => (artistsByTrack.has(play.trackId) ? [play.trackId] : [])),
		topArtists: top((play) => artistsByTrack.get(play.trackId) ?? []),
		habits,
		// Every song played in the period with its plays, most played first.
		played: tally(current.map((play) => play.trackId)).map(([trackId, playCount]) => ({ trackId, playCount })),
		lastPlayed: last ? { trackId: last.trackId, at: last.startedAt } : null,
		// Start of the period as an instant, for filtering other records.
		since: length === null ? null : new Date(firstDay * DAY_MS - utcOffsetMinutes * 60_000),
	}
}
