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
				<ReplayArtwork
					kicker="Station"
					:title="'Made\nfor You'"
					period="station"
					:top-artists="[]"
					:footer="loading ? 'Starting…' : stationName"
					gradient="violet"
					animate
				/>
			</button>
		</Slider>
	</section>
</template>

<style lang="scss" scoped>
.station-card {
	position: relative;
	flex: 0 0 18.5rem;
	aspect-ratio: 296 / 394;
	overflow: hidden;
	padding: 0;
	border: 0;
	border-radius: 0.75rem;
	background: transparent;
	font: inherit;
	text-align: left;
	cursor: pointer;
	box-shadow: 0 0.25rem 0.75rem rgb(0 0 0 / 18%);

	&:focus-visible {
		outline: 2px solid currentColor;
		outline-offset: 3px;
	}
}
</style>
