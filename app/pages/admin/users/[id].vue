<script setup lang="ts">
const route = useRoute()

definePageMeta({ layout: "admin", middleware: "admin" })
</script>

<template>
	<div class="user-listening">
		<Button type="link" to="/admin/users" icon-name="lucide:arrow-left">Users</Button>
		<ListeningDashboard :user-id="String(route.params.id)" />
	</div>
</template>

<style lang="scss" scoped>
.user-listening {
	display: flex;
	flex-direction: column;
	align-items: flex-start;
	gap: 1rem;

	> :deep(.listening-page) {
		align-self: stretch;
	}
}
</style>
