<script setup lang="ts">
// Set --line-chart-height on a parent to change the height of the line.
const props = defineProps<{
	points: Array<{ key: string; value: number }>
	// What is measured, for screen readers.
	label: string
	format: (value: number) => string
}>()

const max = computed(() => Math.max(1, ...props.points.map((point) => point.value)))

// The drawing is 100 by 100 units, stretched to the chart's size.
const step = computed(() => 100 / Math.max(1, props.points.length - 1))
// In the drawing's units, which are also percentages of the chart.
const coordinates = computed(() =>
	props.points.map((point, index) => ({
		x: index * step.value,
		y: 100 - (point.value / max.value) * 100,
	})),
)
const line = computed(() => {
	const path = coordinates.value.map(({ x, y }) => `${x},${y}`)
	// A single point has no length, so it is drawn as a level line.
	if (path.length === 1) path.push(`100,${coordinates.value[0]!.y}`)
	return path.join(" ")
})

const hovered = ref<number | null>(null)
watch(() => props.points, () => (hovered.value = null))
const active = computed(() => {
	if (hovered.value === null) return null
	const point = props.points[hovered.value]
	const at = coordinates.value[hovered.value]
	return point && at ? { ...point, ...at } : null
})

// Keys are the listener's own days (YYYY-MM-DD) or months (YYYY-MM).
const shortLabel = (key: string) =>
	new Date(key).toLocaleDateString("en", {
		month: "short",
		...(key.length > 7 ? { day: "numeric" } : { year: "numeric" }),
		timeZone: "UTC",
	})
const fullLabel = (key: string) =>
	new Date(key).toLocaleDateString("en", {
		month: "long",
		year: "numeric",
		...(key.length > 7 ? { weekday: "short", day: "numeric" } : {}),
		timeZone: "UTC",
	})
const describe = (point: { key: string; value: number }) => `${fullLabel(point.key)}: ${props.format(point.value)}`
</script>

<template>
	<figure class="chart">
		<div class="plot" @pointerleave="hovered = null">
			<svg viewBox="0 0 100 100" preserveAspectRatio="none" role="group" :aria-label="props.label">
				<polyline :points="line" vector-effect="non-scaling-stroke" />
				<!-- A level stroke with no length draws a dot that the stretching leaves round. -->
				<!-- Moved with a transform, which every browser can animate, unlike the path itself. -->
				<Transition name="hover">
					<path
						v-if="active"
						class="dot"
						d="M0 0h0"
						:style="{ transform: `translate(${active.x}px, ${active.y}px)` }"
						vector-effect="non-scaling-stroke"
					/>
				</Transition>
				<!-- An unseen strip around each point, to hover. -->
				<rect
					v-for="(point, index) in props.points"
					:key="point.key"
					:x="index * step - step / 2"
					y="0"
					:width="step"
					height="100"
					role="img"
					:aria-label="describe(point)"
					@pointerenter="hovered = index"
				/>
			</svg>
			<Transition name="hover">
				<Tooltip v-if="active" :x="active.x" :y="active.y">
					<strong>{{ props.format(active.value) }}</strong>
					<div class="date">{{ fullLabel(active.key) }}</div>
				</Tooltip>
			</Transition>
		</div>
		<figcaption v-if="props.points.length">
			<span>{{ shortLabel(props.points[0]!.key) }}</span>
			<span>{{ shortLabel(props.points.at(-1)!.key) }}</span>
		</figcaption>
	</figure>
</template>

<style lang="scss" scoped>
@use "@/styles/variables" as *;
@use "@/styles/util" as *;

.plot {
	position: relative;
	display: flex;
	height: var(--line-chart-height, 8rem);
	// Room for the line's thickness at the highest and lowest values.
	padding: 1px 0;

	svg {
		flex: 1;
		min-width: 0;
		overflow: visible;
	}
}

polyline {
	fill: none;
	stroke: $color-accent;
	stroke-width: 2px;
	stroke-linejoin: round;
	stroke-linecap: round;
}

rect {
	fill: transparent;
}

.dot {
	stroke: $color-text;
	stroke-width: 8px;
	stroke-linecap: round;
	pointer-events: none;
	transition:
		transform 0.15s ease,
		opacity 0.15s ease;
}

.hover-enter-from,
.hover-leave-to {
	opacity: 0;
}

@media (prefers-reduced-motion: reduce) {
	.dot {
		transition: opacity 0.15s ease;
	}
}

.date {
	opacity: 0.65;
}

figcaption {
	display: flex;
	justify-content: space-between;
	margin-top: 0.5rem;
	@include fontSize(12px);
	opacity: 0.65;
}
</style>
