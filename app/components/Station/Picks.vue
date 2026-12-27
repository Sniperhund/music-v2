<script setup lang="ts">
const { data: user } = await useApiFetch<{ name: string }>("/user")
const { playStation } = usePlayer()
const { show } = useToast()

const stationName = computed(() => (user.value?.name ? `${user.value.name}’s Station` : "Your Station"))
const loading = ref(false)

const start = async () => {
	loading.value = true
	try {
		await playStation()
	} catch {
		show("Your station could not be started.", "error")
	} finally {
		loading.value = false
	}
}
</script>

<template>
	<section>
		<Slider title="Top Picks for You">
			<button type="button" class="station-card" :aria-busy="loading" @click="start">
				<span class="chevron outer" aria-hidden="true"></span>
				<span class="chevron middle" aria-hidden="true"></span>
				<span class="chevron inner" aria-hidden="true"></span>
				<span class="caption">
					<span class="kicker">{{ loading ? "Starting…" : "Made for You" }}</span>
					<strong class="name">{{ stationName }}</strong>
				</span>
			</button>
		</Slider>
	</section>
</template>

<style lang="scss" scoped>
@use "@/styles/util" as *;

.station-card {
	position: relative;
	flex: 0 0 18.5rem;
	aspect-ratio: 296 / 394;
	overflow: hidden;
	padding: 0;
	border: 0;
	border-radius: 0.75rem;
	background: linear-gradient(90deg, #ff6fa8, #f4294f);
	color: white;
	font: inherit;
	text-align: left;
	cursor: pointer;
	box-shadow: 0 0.25rem 0.75rem rgb(0 0 0 / 18%);

	&:focus-visible {
		outline: 2px solid currentColor;
		outline-offset: -4px;
	}
}

.chevron {
	position: absolute;
	inset: 0;
	transition: transform 0.6s ease;
}

.outer {
	background: linear-gradient(90deg, #ff8a5c, #ff74ad);
	clip-path: polygon(0 0, 100% 50%, 0 100%);
}

.middle {
	background: linear-gradient(90deg, #ff7a3d, #ff8593);
	clip-path: polygon(0 0, 65% 50%, 0 100%);
}

.inner {
	background: linear-gradient(90deg, #ff6a1f, #ff9a62);
	clip-path: polygon(0 0, 18% 50%, 0 100%);
}

.station-card:hover {
	.middle {
		transform: translateX(3%);
	}

	.inner {
		transform: translateX(6%);
	}
}

.caption {
	position: absolute;
	inset: auto 0 0;
	display: flex;
	flex-direction: column;
	padding: 2rem 1.25rem 1.25rem;
	background: linear-gradient(transparent, rgb(0 0 0 / 45%));
}

.kicker {
	@include fontSize(12px);
	opacity: 0.75;
}

.name {
	@include fontSize(14px);
	font-weight: 600;
}
</style>
