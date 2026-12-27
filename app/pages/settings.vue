<script setup lang="ts">
useHead({ title: "Settings" })
</script>

<template>
	<section class="settings-page">
		<h1>Settings</h1>

		<SettingsEqualizer />
		<SettingsYourData />
	</section>
</template>

<style lang="scss" scoped>
@use "@/styles/util" as *;

.settings-page {
	padding-bottom: 2rem;

	h1 {
		@include fontSize(32px);
		font-weight: 700;
		margin-bottom: 1rem;
	}
}
</style>
