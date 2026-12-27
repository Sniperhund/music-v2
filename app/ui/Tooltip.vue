<script setup lang="ts">
// A small label above a point, given in percent of the nearest positioned ancestor.
const props = defineProps<{ x: number; y: number }>()
</script>

<template>
	<!-- Shifted left by as much as it is across, so it stays inside at both edges. -->
	<div
		class="tooltip"
		role="tooltip"
		:style="{ left: `${props.x}%`, top: `${props.y}%`, transform: `translate(-${props.x}%, calc(-100% - 0.6rem))` }"
	>
		<slot />
	</div>
</template>

<style lang="scss" scoped>
@use "@/styles/variables" as *;
@use "@/styles/util" as *;

.tooltip {
	position: absolute;
	z-index: 5;
	padding: 0.35rem 0.6rem;
	border: 1px solid $color-border;
	border-radius: $border-radius-standard;
	background: $color-secondary-background;
	@include fontSize(13px);
	line-height: 1.4;
	white-space: nowrap;
	pointer-events: none;
	// Glides when the point changes, and fades under a caller's <Transition>.
	transition:
		left 0.15s ease,
		top 0.15s ease,
		transform 0.15s ease,
		opacity 0.15s ease;
}

@media (prefers-reduced-motion: reduce) {
	.tooltip {
		transition: opacity 0.15s ease;
	}
}
</style>
