<script setup lang="ts">
import { cfetch } from "@/utils/cfetch"
import { clearRequestCache } from "@/utils/requestCache"

interface UserData {
	playCount: number
	skipCount: number
	queueCount: number
	searchCount: number
	exposureCount: number
	savedCount: number
	likedCount: number
	dislikedCount: number
	recentAlbumCount: number
	playlistCount: number
}

const { data, status, error, refresh } = useApiFetch<UserData>("/user/data")
const { discardPlayback } = usePlayer()
const toast = useToast()
const confirmOpen = ref(false)
const deleting = ref(false)

// The numbers move while music plays, so do not show a cached visit.
onMounted(() => {
	clearRequestCache()
	void refresh()
})

const stored = computed(() => {
	const counts = data.value
	if (!counts) return []
	return [
		["Plays in your listening history", counts.playCount],
		["Skipped songs", counts.skipCount],
		["Songs you queued", counts.queueCount],
		["Searches", counts.searchCount],
		["Times recommendations were shown", counts.exposureCount],
		["Saved songs", counts.savedCount],
		["Liked songs", counts.likedCount],
		["\"Not for me\" songs", counts.dislikedCount],
		["Playlists", counts.playlistCount],
		["Recently played albums", counts.recentAlbumCount],
	] as const
})

const deleteData = async () => {
	if (deleting.value) return
	deleting.value = true
	try {
		// First, so the player does not write the current song back afterwards.
		await discardPlayback()
		await cfetch("/user/data", { method: "DELETE" })
		window.localStorage.removeItem("music-v2-recently-played")
		clearRequestCache()
		await refreshNuxtData()
		confirmOpen.value = false
		toast.show("Your data was deleted", "success")
	} catch {
		toast.show("Your data could not be deleted", "error")
	} finally {
		deleting.value = false
	}
}
</script>

<template>
	<section class="your-data">
		<h2>What we store</h2>

		<p v-if="!data && status === 'error'" class="muted" role="alert">
			{{ error?.data?.message ?? "Your data could not be loaded." }}
		</p>
		<p v-else-if="!data" class="muted" role="status">Loading…</p>
		<dl v-else class="stored">
			<template v-for="[label, count] in stored" :key="label">
				<dt>{{ label }}</dt>
				<dd>{{ count.toLocaleString("en") }}</dd>
			</template>
		</dl>

		<p class="muted">
			We also store your settings, the type of device you play on and your playback position, to make the app
			yours. See <NuxtLink to="/listening">your listening</NuxtLink> for what you have been playing.
		</p>
		<Button @click="confirmOpen = true">Delete my data</Button>

		<Modal v-model:open="confirmOpen" :dismissible="!deleting">
			<div class="confirm" role="dialog" aria-modal="true" aria-labelledby="delete-data-title">
				<h2 id="delete-data-title">Delete all your data?</h2>
				<p>
					This permanently deletes your listening history and Replays, saved songs, playlists,
					recently played, searches and other activity, likes, "not for me" choices and settings,
					including equalizer presets.
				</p>
				<p>Your account stays and you remain signed in. This cannot be undone.</p>
				<div class="actions">
					<Button variant="ghost" :disabled="deleting" @click="confirmOpen = false">Cancel</Button>
					<Button class="delete" :disabled="deleting" @click="deleteData">
						{{ deleting ? "Deleting…" : "Delete everything" }}
					</Button>
				</div>
			</div>
		</Modal>
	</section>
</template>

<style lang="scss" scoped>
@use "@/styles/variables" as *;
@use "@/styles/util" as *;

.your-data {
	display: flex;
	flex-direction: column;
	align-items: flex-start;
	gap: 1rem;
	margin-top: 2rem;
	border: 1px solid $color-border;
	border-radius: $border-radius-standard;
	padding: 1.5rem;

	> h2 {
		@include fontSize(20px);
		font-weight: 700;
	}
}

.stored {
	display: grid;
	grid-template-columns: auto auto;
	gap: 0.25rem 2rem;

	dd {
		text-align: right;
		font-variant-numeric: tabular-nums;
	}
}

.muted a {
	color: inherit;
}

.confirm {
	display: flex;
	flex-direction: column;
	gap: 0.6rem;
	line-height: 1.5;
}

.muted {
	@include fontSize(14px);
	opacity: 0.65;
}

.confirm h2 {
	font-size: 1.1rem;
	font-weight: 600;
}

.actions {
	display: flex;
	justify-content: flex-end;
	gap: 0.5rem;
}

.actions .delete {
	background: $color-accent;

	&:disabled {
		cursor: wait;
		opacity: 0.65;
	}
}
</style>
