import mongoose from "mongoose"
import { parseListenContext } from "#server/utils/activity"
import { parseIntervals } from "#shared/utils/coverage"

const isShortText = (value: unknown): value is string => typeof value === "string" && value.length >= 1 && value.length <= 100
const isId = (value: unknown): value is string => typeof value === "string" && mongoose.isValidObjectId(value)

// Optional and invalid parts are dropped, so older clients and bad values never cost the handoff.
export function parseHandoffListen(value: unknown) {
	const listen = value as Record<string, unknown> | undefined
	if (!listen || !isShortText(listen.sessionId) || !isId(listen.trackId)) return null
	const seconds = listen.seconds
	if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds < 0) return null
	const startedAt = typeof listen.startedAt === "string" ? listen.startedAt : ""
	if (!Number.isFinite(Date.parse(startedAt))) return null
	const { source, intent } = parseListenContext(listen)
	return {
		sessionId: listen.sessionId,
		trackId: listen.trackId,
		seconds,
		heard: parseIntervals(listen.heard),
		startedAt,
		source,
		intent,
		recommendationId: isId(listen.recommendationId) ? listen.recommendationId : undefined,
	}
}

export function parseHandoffPick(value: unknown) {
	const pick = value as Record<string, unknown> | undefined
	if (!pick || !isId(pick.trackId) || !isId(pick.recommendationId)) return null
	return { trackId: pick.trackId, recommendationId: pick.recommendationId }
}
