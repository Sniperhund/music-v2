<script setup lang="ts">
import { EQ_LIMITS, eqBandHasGain, type EqBand } from "#shared/utils/equalizer"
import { equalizerResponse } from "~/utils/equalizer"
import { clampToLimit } from "~/utils/equalizerFile"

const props = defineProps<{ bands: EqBand[]; off?: boolean }>()
const selected = defineModel<number>("selected", { required: true })
const emit = defineEmits<{
	(e: "change", index: number, changes: Partial<EqBand>): void
	(e: "add", frequency: number, gain: number): void
}>()

const { min: MIN_FREQUENCY, max: MAX_FREQUENCY } = EQ_LIMITS.frequency
const RANGE = EQ_LIMITS.gain.max
const SPAN = MAX_FREQUENCY / MIN_FREQUENCY

// Positions are percentages: frequency is logarithmic, gain linear with 0 dB in the middle.
const toX = (frequency: number) => (Math.log(frequency / MIN_FREQUENCY) / Math.log(SPAN)) * 100
const toY = (gain: number) => 50 - (gain / RANGE) * 50

const frequencies = Array.from({ length: 240 }, (_, index) => MIN_FREQUENCY * SPAN ** (index / 239))

// Web Audio is only available in the browser.
const mounted = ref(false)
onMounted(() => (mounted.value = true))

const path = computed(() => {
	if (!mounted.value) return ""
	const { curve } = equalizerResponse(props.bands, frequencies)
	return curve
		.map((gain, index) => `${index ? "L" : "M"}${toX(frequencies[index]!) * 10} ${toY(gain) * 10}`)
		.join(" ")
})

const frequencyLines = [50, 100, 200, 500, 1000, 2000, 5000, 10000]
const gainLines = [18, 12, 6, 0, -6, -12, -18]

const plot = useTemplateRef("plot")

const readPointer = (event: MouseEvent) => {
	const rect = plot.value!.getBoundingClientRect()
	const x = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width))
	const y = Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height))
	return {
		frequency: Math.round(clampToLimit(MIN_FREQUENCY * SPAN ** x, "frequency")),
		gain: Math.round((0.5 - y) * 2 * RANGE * 10) / 10,
	}
}

const move = (index: number, frequency: number, gain: number) =>
	emit("change", index, {
		frequency: Math.round(clampToLimit(frequency, "frequency")),
		...(eqBandHasGain(props.bands[index]!.type) ? { gain: Math.round(clampToLimit(gain, "gain") * 10) / 10 } : {}),
	})

const onPointerDown = (index: number, event: PointerEvent) => {
	selected.value = index
	;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
}

const onPointerMove = (index: number, event: PointerEvent) => {
	if (!(event.currentTarget as HTMLElement).hasPointerCapture(event.pointerId)) return
	const { frequency, gain } = readPointer(event)
	move(index, frequency, gain)
}

const onKey = (index: number, event: KeyboardEvent) => {
	const band = props.bands[index]!
	const steps: Record<string, [number, number]> = {
		ArrowLeft: [2 ** (-1 / 12), 0],
		ArrowRight: [2 ** (1 / 12), 0],
		ArrowUp: [1, 0.5],
		ArrowDown: [1, -0.5],
	}
	const step = steps[event.key]
	if (!step) return
	event.preventDefault()
	move(index, band.frequency * step[0], band.gain + step[1])
}

// Scrolling over a point widens or narrows its band.
const onWheel = (index: number, event: WheelEvent) => {
	const q = props.bands[index]!.q * (event.deltaY < 0 ? 1.1 : 1 / 1.1)
	emit("change", index, { q: Math.round(clampToLimit(q, "q") * 100) / 100 })
}

const onAdd = (event: MouseEvent) => {
	const { frequency, gain } = readPointer(event)
	emit("add", frequency, gain)
}

const formatFrequency = (frequency: number) => (frequency < 1000 ? `${frequency}` : `${frequency / 1000}k`)
</script>

<template>
	<div class="graph" :class="{ off: props.off }">
		<div ref="plot" class="plot" @dblclick="onAdd">
			<span v-for="frequency in frequencyLines" :key="frequency" class="line vertical" :style="{ left: `${toX(frequency)}%` }">
				<span>{{ formatFrequency(frequency) }}</span>
			</span>
			<span v-for="gain in gainLines" :key="gain" class="line horizontal" :class="{ zero: gain === 0 }" :style="{ top: `${toY(gain)}%` }">
				<span>{{ gain > 0 ? `+${gain}` : gain }}</span>
			</span>

			<svg viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true">
				<path :d="path" />
			</svg>

			<button
				v-for="(band, index) in props.bands"
				:key="index"
				type="button"
				class="point"
				:class="{ selected: index === selected, disabled: !band.enabled }"
				:style="{ left: `${toX(band.frequency)}%`, top: `${toY(eqBandHasGain(band.type) ? band.gain : 0)}%` }"
				:aria-label="`Band ${index + 1}: ${band.frequency} Hz, ${band.gain} dB. Arrow keys move it.`"
				@focus="selected = index"
				@pointerdown="onPointerDown(index, $event)"
				@pointermove="onPointerMove(index, $event)"
				@keydown="onKey(index, $event)"
				@wheel.prevent="onWheel(index, $event)"
				@dblclick.stop
			/>
		</div>
	</div>
</template>

<style lang="scss" scoped>
@use "@/styles/variables" as *;
@use "@/styles/util" as *;

.graph {
	border: 1px solid $color-border;
	border-radius: $border-radius-standard;
	// Keeps points at the edges and the labels inside the border.
	padding: 0.75rem 0.75rem 1.5rem 2.25rem;
	transition: opacity 0.2s;

	&.off {
		opacity: 0.45;
	}
}

.plot {
	position: relative;
	height: 16rem;
	user-select: none;
}

svg {
	position: absolute;
	inset: 0;
	width: 100%;
	height: 100%;
	overflow: hidden;
	pointer-events: none;

	path {
		fill: none;
		stroke: $color-accent;
		stroke-width: 2px;
		vector-effect: non-scaling-stroke;
	}
}

.line {
	position: absolute;
	pointer-events: none;

	span {
		position: absolute;
		@include fontSize(11px);
		opacity: 0.55;
	}

	&.vertical {
		top: 0;
		bottom: 0;
		border-left: 1px solid $color-button;

		span {
			top: 100%;
			transform: translateX(-50%);
			padding-top: 0.25rem;
		}
	}

	&.horizontal {
		left: 0;
		right: 0;
		border-top: 1px solid $color-button;

		span {
			right: 100%;
			transform: translateY(-50%);
			padding-right: 0.75rem;
		}
	}

	&.zero {
		border-color: $color-border;
	}
}

.point {
	position: absolute;
	width: 14px;
	height: 14px;
	padding: 0;
	border-radius: 50%;
	background: $color-slider-monochrome;
	transform: translate(-50%, -50%);
	cursor: grab;
	touch-action: none;

	&.selected {
		background: $color-accent;
		box-shadow: 0 0 0 2px $color-slider-monochrome;
	}

	&.disabled {
		opacity: 0.4;
	}

	&:focus-visible {
		outline: 2px solid $color-accent;
		outline-offset: 4px;
	}
}
</style>
