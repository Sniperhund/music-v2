import { EQ_FREQUENCIES } from "#shared/utils/settings"

// Peaking filters about one octave wide, matching the spacing of EQ_FREQUENCIES.
const PEAKING_Q = 1.41

let context: AudioContext | null = null
let preamp: GainNode
let filters: BiquadFilterNode[] = []
const connected = new WeakSet<HTMLMediaElement>()
let latest: { element?: HTMLMediaElement; enabled: boolean; gains: number[] }

const createChain = () => {
	context = new AudioContext({ latencyHint: "playback" })
	preamp = context.createGain()
	filters = EQ_FREQUENCIES.map((frequency, index) => {
		const filter = context!.createBiquadFilter()
		filter.type = index === 0 ? "lowshelf" : index === EQ_FREQUENCIES.length - 1 ? "highshelf" : "peaking"
		filter.frequency.value = frequency
		filter.Q.value = PEAKING_Q
		return filter
	})
	const output = filters.reduce<AudioNode>((node, filter) => node.connect(filter), preamp)
	output.connect(context.destination)
}

// The loudest boost of the combined filters, so the preamp can cancel it and avoid clipping.
const peakGain = () => {
	const frequencies = Float32Array.from({ length: 128 }, (_, index) => 20 * 1000 ** (index / 127))
	const total = new Float32Array(frequencies.length).fill(1)
	const magnitude = new Float32Array(frequencies.length)
	const phase = new Float32Array(frequencies.length)
	for (const filter of filters) {
		filter.getFrequencyResponse(frequencies, magnitude, phase)
		magnitude.forEach((value, index) => (total[index]! *= value))
	}
	return Math.max(1, ...total)
}

const update = () => {
	const { element, enabled, gains } = latest
	filters.forEach((filter, index) => (filter.gain.value = enabled ? (gains[index] ?? 0) : 0))
	preamp.gain.value = 1 / peakGain()

	// Without CORS the browser silences audio routed through Web Audio.
	if (!enabled || !element?.crossOrigin || connected.has(element)) return
	context!.createMediaElementSource(element).connect(preamp)
	connected.add(element)
}

export function applyEqualizer(element: HTMLMediaElement | undefined, enabled: boolean, gains: number[]) {
	latest = { element, enabled, gains }
	// Leave playback untouched for anyone who never turns the equalizer on.
	if (!context && !enabled) return
	if (!context) createChain()

	// An element routed into a suspended context is silent, so only connect once it runs.
	if (context!.state === "running") update()
	else void context!.resume().then(update).catch(() => {})
}
