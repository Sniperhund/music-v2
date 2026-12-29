import { AudioSettingsDocument } from "#server/models/audio-settings"
import { AUDIO_DEFAULTS, AUDIO_LIMITS, AUDIO_MODES, type AccountOverride, type AudioMode, type AudioSettings } from "#shared/utils/audio"

const ID = "station"

/** Keeps only known values of the right kind, within their limits. */
export function cleanSettings(values: unknown): Partial<AudioSettings> {
	const source = (values ?? {}) as Record<string, unknown>
	const result: Record<string, unknown> = {}
	if (AUDIO_MODES.includes(source.mode as AudioMode)) result.mode = source.mode
	for (const [key, limit] of Object.entries(AUDIO_LIMITS)) {
		const value = source[key]
		if (typeof value !== "number" || !Number.isFinite(value)) continue
		const clamped = Math.min(limit.max, Math.max(limit.min, value))
		result[key] = limit.integer ? Math.round(clamped) : clamped
	}
	return result
}

export async function getAudioSettings() {
	const stored = await AudioSettingsDocument.findById(ID).lean<any>()
	return {
		settings: { ...AUDIO_DEFAULTS, ...cleanSettings(stored?.values) } as AudioSettings,
		overrides: ((stored?.overrides ?? []) as { userId: unknown; mode: AudioMode }[])
			.map((entry): AccountOverride => ({ userId: String(entry.userId), mode: entry.mode })),
		version: (stored?.version as number | undefined) ?? 0,
	}
}

export async function updateAudioSettings(values: unknown) {
	const changes = Object.fromEntries(Object.entries(cleanSettings(values)).map(([key, value]) => [`values.${key}`, value]))
	if (!Object.keys(changes).length) return
	await AudioSettingsDocument.updateOne({ _id: ID }, { $set: { ...changes, updatedAt: new Date() }, $inc: { version: 1 } }, { upsert: true })
}

/** A null mode removes the account's override. */
export async function setAccountOverride(userId: unknown, mode: AudioMode | null) {
	await AudioSettingsDocument.updateOne({ _id: ID }, { $pull: { overrides: { userId } } })
	await AudioSettingsDocument.updateOne(
		{ _id: ID },
		{ ...(mode ? { $push: { overrides: { userId, mode } } } : {}), $set: { updatedAt: new Date() }, $inc: { version: 1 } },
		{ upsert: true },
	)
}
