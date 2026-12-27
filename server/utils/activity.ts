import { UserActivity } from "#server/models/user-activity"
import {
	DEVICE_TYPES,
	END_REASONS,
	PLAY_INTENTS,
	SOURCE_TYPES,
	type ListenContext,
} from "#shared/utils/activity"

export const isOneOf = <T extends string>(values: readonly T[], value: unknown): value is T =>
	values.includes(value as T)

/** Keeps the valid context fields. Invalid ones are dropped, so they never cost the event itself. */
export function parseListenContext(body: Record<string, unknown>): ListenContext {
	const context: ListenContext = {}
	const source = body.source as { type?: unknown; id?: unknown } | undefined
	if (source && isOneOf(SOURCE_TYPES, source.type)) {
		context.source = { type: source.type }
		if (typeof source.id === "string" && source.id.length <= 100) context.source.id = source.id
	}
	if (isOneOf(PLAY_INTENTS, body.intent)) context.intent = body.intent
	if (isOneOf(END_REASONS, body.endReason)) context.endReason = body.endReason
	if (typeof body.shuffle === "boolean") context.shuffle = body.shuffle
	if (typeof body.repeat === "boolean") context.repeat = body.repeat
	const offset = body.utcOffsetMinutes
	if (Number.isInteger(offset) && Math.abs(offset as number) <= 14 * 60) context.utcOffsetMinutes = offset as number
	if (isOneOf(DEVICE_TYPES, body.device)) context.device = body.device
	return context
}

/** For activity recorded alongside a change: failing to record it must not fail the change. */
export async function recordActivity(userId: unknown, activities: Record<string, unknown>[]) {
	if (!activities.length) return
	try {
		await UserActivity.insertMany(activities.map((activity) => ({ ...activity, userId })))
	} catch (error) {
		console.error("Could not record user activity", error)
	}
}
