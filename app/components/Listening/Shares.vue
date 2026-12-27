<script setup lang="ts">
const props = defineProps<{ title: string; items: Array<{ label: string; count: number }>; note?: string }>()

const total = computed(() => props.items.reduce((sum, item) => sum + item.count, 0))
const shares = computed(() =>
	props.items
		.filter((item) => item.count > 0)
		.map((item, index) => ({
			...item,
			percent: (item.count / total.value) * 100,
			// Shades of one colour, strongest first.
			opacity: Math.max(0.15, 0.9 - index * 0.2),
		})),
)
</script>

<template>
	<div class="shares">
		<h3>{{ props.title }}</h3>
		<p v-if="!total" class="muted">Nothing recorded yet.</p>
		<template v-else>
			<div class="bar" aria-hidden="true">
				<div v-for="item in shares" :key="item.label" :style="{ width: `${item.percent}%`, opacity: item.opacity }" />
			</div>
			<ul>
				<li v-for="item in shares" :key="item.label">
					<span class="swatch" :style="{ opacity: item.opacity }" aria-hidden="true">●</span>
					{{ item.label }} {{ Math.round(item.percent) }}%
				</li>
			</ul>
			<p v-if="props.note" class="muted">{{ props.note }}</p>
		</template>
	</div>
</template>

<style lang="scss" scoped>
@use "@/styles/variables" as *;
@use "@/styles/util" as *;

.shares {
	display: flex;
	flex-direction: column;
	gap: 0.6rem;
}

h3 {
	font-weight: 600;
}

.bar {
	display: flex;
	overflow: hidden;
	height: 0.5rem;
	border-radius: $border-radius-standard;
	background: $color-button;

	div {
		background: $color-text;
	}
}

ul {
	display: flex;
	flex-wrap: wrap;
	gap: 0.25rem 0.75rem;
	list-style: none;
	@include fontSize(14px);
}

.muted {
	@include fontSize(12px);
	opacity: 0.65;
}
</style>
