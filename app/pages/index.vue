<script setup lang="ts">
import ReplayCards from "~/components/Replay/Cards.vue"

useHead({ title: "Home" })
</script>

<template>
	<section class="home-page">
		<h1>Home</h1>
		<StationPicks />
		<AlbumRecentlyPlayed />
		<AlbumNewForYou />
		<ReplayCards />
	</section>
</template>

<style lang="scss" scoped>
@use "@/styles/util" as *;

.home-page {
	h1 {
		@include fontSize(32px);
		font-weight: 700;
		margin-bottom: 1rem;
	}

	// One gap between sections; sections that render nothing take no space.
	h1 ~ :deep(* + *) {
		margin-top: 2rem;
	}
}
</style>
