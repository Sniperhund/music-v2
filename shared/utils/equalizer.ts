// Equalizer definitions shared by the settings API and the player.

export const EQ_FREQUENCIES = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000]
// Range of the sliders in simple mode.
export const EQ_MAX_GAIN = 12

export const EQ_BAND_TYPES = ["peaking", "lowshelf", "highshelf", "lowpass", "highpass", "notch"] as const
export const EQ_LIMITS = {
	frequency: { min: 20, max: 20000 },
	gain: { min: -24, max: 24 },
	q: { min: 0.1, max: 30 },
}
export const EQ_MAX_BANDS = 32
export const EQ_MAX_PRESETS = 20
export const EQ_MAX_PRESET_NAME = 40

export type EqBandType = (typeof EQ_BAND_TYPES)[number]
export type EqBand = { type: EqBandType; frequency: number; gain: number; q: number; enabled: boolean }
export type EqPreset = { name: string; bands: EqBand[] }
export type EqMode = "simple" | "advanced"

export const eqBandHasGain = (type: EqBandType) => type === "peaking" || type === "lowshelf" || type === "highshelf"
// Shelves have a fixed slope, so Q does nothing for them.
export const eqBandHasQ = (type: EqBandType) => type !== "lowshelf" && type !== "highshelf"

export const DEFAULT_EQ_BANDS: EqBand[] = [
	{ type: "lowshelf", frequency: 80, gain: 0, q: 0.7, enabled: true },
	{ type: "peaking", frequency: 250, gain: 0, q: 1, enabled: true },
	{ type: "peaking", frequency: 1000, gain: 0, q: 1, enabled: true },
	{ type: "peaking", frequency: 4000, gain: 0, q: 1, enabled: true },
	{ type: "highshelf", frequency: 10000, gain: 0, q: 0.7, enabled: true },
]

// The simple mode sliders as filters about one octave wide.
export const graphicEqBands = (gains: number[]): EqBand[] =>
	EQ_FREQUENCIES.map((frequency, index) => ({
		type: index === 0 ? "lowshelf" : index === EQ_FREQUENCIES.length - 1 ? "highshelf" : "peaking",
		frequency,
		gain: gains[index] ?? 0,
		q: 1.41,
		enabled: true,
	}))

const isInRange = (value: unknown, { min, max }: { min: number; max: number }) =>
	typeof value === "number" && value >= min && value <= max

const hasExactKeys = (value: unknown, keys: string[]): value is Record<string, unknown> =>
	Boolean(value) &&
	typeof value === "object" &&
	Object.keys(value as object).length === keys.length &&
	keys.every((key) => Object.hasOwn(value as object, key))

export const isEqBands = (value: unknown): value is EqBand[] =>
	Array.isArray(value) &&
	value.length <= EQ_MAX_BANDS &&
	value.every(
		(band) =>
			hasExactKeys(band, ["type", "frequency", "gain", "q", "enabled"]) &&
			EQ_BAND_TYPES.includes(band.type as EqBandType) &&
			isInRange(band.frequency, EQ_LIMITS.frequency) &&
			isInRange(band.gain, EQ_LIMITS.gain) &&
			isInRange(band.q, EQ_LIMITS.q) &&
			typeof band.enabled === "boolean",
	)

export const isEqPresets = (value: unknown): value is EqPreset[] =>
	Array.isArray(value) &&
	value.length <= EQ_MAX_PRESETS &&
	value.every(
		(preset) =>
			hasExactKeys(preset, ["name", "bands"]) &&
			typeof preset.name === "string" &&
			preset.name.trim().length > 0 &&
			preset.name.length <= EQ_MAX_PRESET_NAME &&
			isEqBands(preset.bands),
	)
