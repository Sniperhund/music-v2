<script setup lang="ts">
import { formatDuration } from "@/utils/duration"

const props = defineProps<{ points: Array<{ key: string; listenedSeconds: number }> }>()

const max = computed(() => Math.max(1, ...props.points.map((point) => point.listenedSeconds)))

// Keys are the listener's own days (YYYY-MM-DD) or months (YYYY-MM).
const label = (key: string) =>
	new Date(key).toLocaleDateString("en", {
		month: "short",
		...(key.length > 7 ? { day: "numeric" } : { year: "numeric" }),
		timeZone: "UTC",
	})
const describe = (point: { key: string; listenedSeconds: number }) =>
	`${label(point.key)}: ${formatDuration(point.listenedSeconds)}`
</script>

<template>
	<figure class="chart">
		<div class="bars">
			<div
				v-for="point in props.points"
				:key="point.key"
				class="column"
				role="img"
				:title="describe(point)"
				:aria-label="describe(point)"
			>
				<div class="bar" :style="{ height: `${(point.listenedSeconds / max) * 100}%` }" />
			</div>
		</div>
		<figcaption v-if="props.points.length">
			<span>{{ label(props.points[0]!.key) }}</span>
			<span>{{ label(props.points.at(-1)!.key) }}</span>
		</figcaption>
	</figure>
</template>

<style lang="scss" scoped>
@use "@/styles/variables" as *;
@use "@/styles/util" as *;

.bars {
	display: flex;
	gap: 2px;
	height: 8rem;
}

.column {
	display: flex;
	flex: 1;
	align-items: flex-end;
}

.bar {
	flex: 1;
	border-radius: $border-radius-sm;
	background: $color-accent;
}

figcaption {
	display: flex;
	justify-content: space-between;
	margin-top: 0.5rem;
	@include fontSize(12px);
	opacity: 0.65;
}
</style>
