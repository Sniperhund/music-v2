<script setup lang="ts">
import { cfetch } from "@/utils/cfetch"
import { clearRequestCache } from "@/utils/requestCache"

const { discardPlayback } = usePlayer()
const toast = useToast()
const confirmOpen = ref(false)
const deleting = ref(false)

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
		<h2>Your data</h2>

		<p class="muted">
			We store your listening history, skips, queueing, searches, recommendations shown to you, saved songs,
			likes, playlists, settings, device type and playback position to make the app yours.
		</p>
		<div class="actions">
			<Button type="link" to="/listening">See your listening</Button>
			<Button @click="confirmOpen = true">Delete my data</Button>
		</div>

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
	flex-wrap: wrap;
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
