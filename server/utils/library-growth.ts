import type { Model } from "mongoose"

const DAY_MS = 24 * 60 * 60 * 1000
// A younger library is shown per day, an older one per month.
const MAX_DAILY_SPAN_DAYS = 92

// The number of documents at the end of each day or month (UTC), from the first one added until today.
// The date of adding comes from the ID, as not every model has timestamps.
export async function libraryGrowth(model: Model<any>) {
	const days = await model.aggregate<{ _id: string; count: number }>([
		{ $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: { $toDate: "$_id" } } }, count: { $sum: 1 } } },
		{ $sort: { _id: 1 } },
	])
	if (!days.length) return []

	const date = new Date(days[0]!._id)
	const today = new Date()
	const length = today.getTime() - date.getTime() > MAX_DAILY_SPAN_DAYS * DAY_MS ? 7 : 10
	const keyOf = (value: Date) => value.toISOString().slice(0, length)

	const added = new Map<string, number>()
	for (const day of days) {
		const key = day._id.slice(0, length)
		added.set(key, (added.get(key) ?? 0) + day.count)
	}

	const points: Array<{ key: string; value: number }> = []
	let value = 0
	// Stepping from the first of the month, so that no month is skipped.
	if (length === 7) date.setUTCDate(1)
	while (keyOf(date) <= keyOf(today)) {
		const key = keyOf(date)
		value += added.get(key) ?? 0
		points.push({ key, value })
		if (length === 7) date.setUTCMonth(date.getUTCMonth() + 1)
		else date.setUTCDate(date.getUTCDate() + 1)
	}
	return points
}
