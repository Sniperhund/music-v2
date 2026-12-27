import { eqBandHasQ, type EqBand } from "#shared/utils/equalizer"

let context: AudioContext | null = null
let preamp: GainNode
let filters: BiquadFilterNode[] = []
let responseContext: OfflineAudioContext | null = null
const connected = new WeakSet<HTMLMediaElement>()
let latest: { element?: HTMLMediaElement; enabled: boolean; bands: EqBand[] }

const configure = (filter: BiquadFilterNode, band: EqBand) => {
	filter.type = band.type
	filter.frequency.value = band.frequency
	filter.gain.value = band.gain
	// Web Audio reads Q in decibels for low and high pass filters.
	const isPass = band.type === "lowpass" || band.type === "highpass"
	if (eqBandHasQ(band.type)) filter.Q.value = isPass ? 20 * Math.log10(band.q) : band.q
}

const combinedResponse = (nodes: BiquadFilterNode[], frequencies: Float32Array<ArrayBuffer>) => {
	const total = new Float32Array(frequencies.length).fill(1)
	const magnitude = new Float32Array(frequencies.length)
	const phase = new Float32Array(frequencies.length)
	for (const filter of nodes) {
		filter.getFrequencyResponse(frequencies, magnitude, phase)
		magnitude.forEach((value, index) => (total[index]! *= value))
	}
	return total
}

// The loudest boost of the combined filters, so the preamp can cancel it and avoid clipping.
const peakGain = (nodes: BiquadFilterNode[], bands: EqBand[]) => {
	// The band centres are included so that narrow boosts are not missed between samples.
	const frequencies = Float32Array.from([
		...Array.from({ length: 256 }, (_, index) => 20 * 1000 ** (index / 255)),
		...bands.map((band) => band.frequency),
	])
	return combinedResponse(nodes, frequencies).reduce((peak, value) => Math.max(peak, value), 1)
}

// The curve the bands produce, and the preamp that goes with it, without playing anything.
export function equalizerResponse(bands: EqBand[], frequencies: number[]) {
	responseContext ??= new OfflineAudioContext(1, 1, 48000)
	const active = bands.filter((band) => band.enabled)
	const nodes = active.map((band) => {
		const filter = responseContext!.createBiquadFilter()
		configure(filter, band)
		return filter
	})
	const decibels = (value: number) => 20 * Math.log10(Math.max(value, 1e-6))
	return {
		curve: Array.from(combinedResponse(nodes, Float32Array.from(frequencies)), decibels),
		preamp: -decibels(peakGain(nodes, active)),
	}
}

const connectChain = (length: number) => {
	preamp.disconnect()
	filters.forEach((filter) => filter.disconnect())
	filters = Array.from({ length }, () => context!.createBiquadFilter())
	const output = filters.reduce<AudioNode>((node, filter) => node.connect(filter), preamp)
	output.connect(context!.destination)
}

const createChain = () => {
	context = new AudioContext({ latencyHint: "playback" })
	preamp = context.createGain()
	connectChain(0)
}

const update = () => {
	const { element, enabled, bands } = latest
	// Disabled means no filters at all, since a pass filter has no neutral gain.
	const active = enabled ? bands.filter((band) => band.enabled) : []
	if (active.length !== filters.length) connectChain(active.length)
	filters.forEach((filter, index) => configure(filter, active[index]!))
	preamp.gain.value = 1 / peakGain(filters, active)

	// Without CORS the browser silences audio routed through Web Audio.
	if (!enabled || !element?.crossOrigin || connected.has(element)) return
	context!.createMediaElementSource(element).connect(preamp)
	connected.add(element)
}

export function applyEqualizer(element: HTMLMediaElement | undefined, enabled: boolean, bands: EqBand[]) {
	latest = { element, enabled, bands }
	// Leave playback untouched for anyone who never turns the equalizer on.
	if (!context && !enabled) return
	if (!context) createChain()

	// An element routed into a suspended context is silent, so only connect once it runs.
	if (context!.state === "running") update()
	else void context!.resume().then(update).catch(() => {})
}
