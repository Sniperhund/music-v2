<script setup lang="ts">
interface VerticalSliderProps {
	min: number
	max: number
	step?: number
	label: string
}

const props = withDefaults(defineProps<VerticalSliderProps>(), { step: 1 })

const value = defineModel<number>({ required: true })

const percentage = computed(() => ((value.value - props.min) / (props.max - props.min)) * 100)

// The fill runs from the middle of the track to the current value.
const fill = computed(() => ({
	"--fill-from": `${Math.min(50, percentage.value)}%`,
	"--fill-to": `${Math.max(50, percentage.value)}%`,
}))
</script>

<template>
	<input
		class="vertical-slider"
		type="range"
		aria-orientation="vertical"
		:aria-label="props.label"
		:min="props.min"
		:max="props.max"
		:step="props.step"
		:value="value"
		:style="fill"
		@input="value = Number(($event.target as HTMLInputElement).value)"
	/>
</template>

<style lang="scss" scoped>
@use "@/styles/variables" as *;

.vertical-slider {
	appearance: none;
	writing-mode: vertical-lr;
	direction: rtl;
	height: 12rem;
	margin: 0;
	background: transparent;
	cursor: pointer;
	touch-action: none;

	&:focus-visible {
		outline: 2px solid $color-accent;
		outline-offset: 2px;
		border-radius: $border-radius-standard;
	}
}

@mixin track {
	width: 6px;
	border-radius: 999px;
	background: linear-gradient(
		to top,
		$color-border var(--fill-from),
		$color-accent var(--fill-from),
		$color-accent var(--fill-to),
		$color-border var(--fill-to)
	);
}

@mixin thumb {
	width: 14px;
	height: 14px;
	border: 0;
	border-radius: 50%;
	background: $color-slider-monochrome;
}

.vertical-slider::-webkit-slider-runnable-track {
	@include track;
}

.vertical-slider::-webkit-slider-thumb {
	appearance: none;
	// Centres the 14px thumb on the 6px track.
	margin-left: -4px;
	@include thumb;
}

.vertical-slider::-moz-range-track {
	@include track;
}

.vertical-slider::-moz-range-thumb {
	@include thumb;
}
</style>
