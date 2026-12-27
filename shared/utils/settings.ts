import {
	DEFAULT_EQ_BANDS,
	EQ_FREQUENCIES,
	EQ_MAX_GAIN,
	graphicEqBands,
	isEqBands,
	isEqPresets,
	type EqBand,
	type EqMode,
	type EqPreset,
} from "#shared/utils/equalizer"

// Per-user settings, stored in the database so they follow the user across clients.
// Add a setting by giving it a default here. The API only accepts keys listed here,
// with a value shaped like the default.
export const DEFAULT_USER_SETTINGS = {
	equalizerEnabled: false as boolean,
	// Each mode keeps its own curve, so switching never overwrites the other.
	equalizerMode: "simple" as EqMode,
	// Simple mode: one gain in dB per entry in EQ_FREQUENCIES.
	equalizerGains: EQ_FREQUENCIES.map(() => 0),
	// Advanced mode.
	equalizerBands: DEFAULT_EQ_BANDS,
	equalizerPresets: [] as EqPreset[],
}

export type UserSettings = typeof DEFAULT_USER_SETTINGS

const validators: Record<keyof UserSettings, (value: unknown) => boolean> = {
	equalizerEnabled: (value) => typeof value === "boolean",
	equalizerMode: (value) => value === "simple" || value === "advanced",
	equalizerGains: (value) =>
		Array.isArray(value) &&
		value.length === EQ_FREQUENCIES.length &&
		value.every((gain) => Number.isFinite(gain) && Math.abs(gain) <= EQ_MAX_GAIN),
	equalizerBands: isEqBands,
	equalizerPresets: isEqPresets,
}

export function isValidSetting(key: string, value: unknown): boolean {
	return Object.hasOwn(validators, key) && validators[key as keyof UserSettings](value)
}

// The filters that the current mode should play through.
export const activeEqBands = (settings: UserSettings): EqBand[] =>
	settings.equalizerMode === "advanced" ? settings.equalizerBands : graphicEqBands(settings.equalizerGains)
