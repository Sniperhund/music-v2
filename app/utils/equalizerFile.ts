import { EQ_LIMITS, EQ_MAX_BANDS, eqBandHasGain, eqBandHasQ, type EqBand, type EqBandType } from "#shared/utils/equalizer"

// The text format of Equalizer APO, which AutoEQ headphone profiles use.

const TYPES: Record<string, EqBandType> = {
	PK: "peaking",
	PEQ: "peaking",
	LS: "lowshelf",
	LSC: "lowshelf",
	HS: "highshelf",
	HSC: "highshelf",
	LP: "lowpass",
	LPQ: "lowpass",
	HP: "highpass",
	HPQ: "highpass",
	NO: "notch",
}

const CODES: Record<EqBandType, string> = {
	peaking: "PK",
	lowshelf: "LSC",
	highshelf: "HSC",
	lowpass: "LPQ",
	highpass: "HPQ",
	notch: "NO",
}

export const clampToLimit = (value: number, key: keyof typeof EQ_LIMITS) =>
	Math.min(EQ_LIMITS[key].max, Math.max(EQ_LIMITS[key].min, value))

export function parseEqualizerFile(text: string): EqBand[] {
	const bands: EqBand[] = []
	for (const line of text.split(/\r?\n/)) {
		const match = line.match(/^\s*Filter(?:\s+\d+)?\s*:\s*(ON|OFF)\s+([A-Z]+)\b(.*)$/i)
		if (!match) continue
		const [, state = "", code = "", values = ""] = match
		const type = TYPES[code.toUpperCase()]
		const read = (name: string) => {
			const found = values.match(new RegExp(`\\b${name}\\s+(-?\\d+(?:\\.\\d+)?)`, "i"))
			return found ? Number(found[1]) : undefined
		}
		const frequency = read("Fc")
		if (!type || frequency === undefined) continue
		bands.push({
			type,
			frequency: clampToLimit(frequency, "frequency"),
			gain: eqBandHasGain(type) ? clampToLimit(read("Gain") ?? 0, "gain") : 0,
			q: clampToLimit(read("Q") ?? 0.707, "q"),
			enabled: state.toUpperCase() === "ON",
		})
	}
	return bands.slice(0, EQ_MAX_BANDS)
}

export const formatEqualizerFile = (bands: EqBand[], preamp: number) =>
	[
		`Preamp: ${preamp.toFixed(1)} dB`,
		...bands.map((band, index) =>
			[
				`Filter ${index + 1}: ${band.enabled ? "ON" : "OFF"} ${CODES[band.type]} Fc ${band.frequency} Hz`,
				eqBandHasGain(band.type) ? `Gain ${band.gain} dB` : "",
				eqBandHasQ(band.type) ? `Q ${band.q}` : "",
			]
				.filter(Boolean)
				.join(" "),
		),
	].join("\n") + "\n"
