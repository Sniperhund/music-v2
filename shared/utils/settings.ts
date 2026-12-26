// Per-user settings, stored in the database so they follow the user across clients.
// Add a setting by giving it a default here. The API only accepts keys listed here,
// with a value shaped like the default.

export const EQ_FREQUENCIES = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000]
export const EQ_MAX_GAIN = 12

export const DEFAULT_USER_SETTINGS = {
	equalizerEnabled: false as boolean,
	// One gain in dB per entry in EQ_FREQUENCIES.
	equalizerGains: EQ_FREQUENCIES.map(() => 0),
} satisfies Record<string, boolean | number | string | number[]>

export type UserSettings = typeof DEFAULT_USER_SETTINGS

export function isValidSetting(key: string, value: unknown): boolean {
	if (!Object.hasOwn(DEFAULT_USER_SETTINGS, key)) return false
	if (key === "equalizerGains")
		return (
			Array.isArray(value) &&
			value.length === EQ_FREQUENCIES.length &&
			value.every((gain) => Number.isFinite(gain) && Math.abs(gain) <= EQ_MAX_GAIN)
		)
	return typeof value === typeof DEFAULT_USER_SETTINGS[key as keyof UserSettings]
}
