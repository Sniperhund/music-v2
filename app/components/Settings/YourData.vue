<script setup lang="ts">
import { cfetch } from "@/utils/cfetch"
import { clearRequestCache } from "@/utils/requestCache"

interface UserData {
	memberSince?: string
	playCount: number
	listenedSeconds: number
	activeDays: number
	trackCount: number
	skipCount: number
	searchCount: number
	savedCount: number
	likedCount: number
	dislikedCount: number
	playlistCount: number
	topTrack: { name: string; playCount: number } | null
	topArtist: { name: string; listenedSeconds: number } | null
	favouriteHour: number | null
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

const plural = (count: number, word: string) => `${count.toLocaleString("en")} ${word}${count === 1 ? "" : "s"}`

const formatDuration = (seconds: number) => {
	const minutes = Math.round(seconds / 60)
	if (minutes < 60) return plural(minutes, "minute")
	return `${plural(Math.floor(minutes / 60), "hour")} and ${plural(minutes % 60, "minute")}`
}

const memberSince = computed(() =>
	data.value?.memberSince
		? new Date(data.value.memberSince).toLocaleDateString("en", { month: "long", year: "numeric", timeZone: "UTC" })
		: null,
)

const listenerType = computed(() => {
	const hour = data.value?.favouriteHour
	if (hour === null || hour === undefined) return null
	if (hour >= 5 && hour < 11) return "an early bird"
	if (hour >= 11 && hour < 17) return "a daytime listener"
	if (hour >= 17 && hour < 23) return "an evening listener"
	return "a night owl"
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
		<h2>Your data</h2>

		<p v-if="!data && status === 'error'" class="muted" role="alert">
			{{ error?.data?.message ?? "Your data could not be loaded." }}
		</p>
		<p v-else-if="!data" class="muted" role="status">Loading…</p>
		<div v-else class="story">
			<p v-if="memberSince">You have been here since <strong>{{ memberSince }}</strong>.</p>
			<p v-if="data.playCount">
				You have listened for <strong>{{ formatDuration(data.listenedSeconds) }}</strong>:
				{{ plural(data.playCount, "play") }} of {{ plural(data.trackCount, "different song") }}
				over {{ plural(data.activeDays, "day") }}.
			</p>
			<p v-else>No listening history yet. Play something and come back.</p>
			<p v-if="data.topTrack">
				Your most played song is <strong>{{ data.topTrack.name }}</strong>,
				{{ plural(data.topTrack.playCount, "time") }} so far.
			</p>
			<p v-if="data.topArtist">
				<strong>{{ data.topArtist.name }}</strong> has had {{ formatDuration(data.topArtist.listenedSeconds) }}
				of your time, more than any other artist.
			</p>
			<p v-if="listenerType">You are <strong>{{ listenerType }}</strong>.</p>
			<p>
				You have {{ plural(data.savedCount, "saved song") }} and {{ plural(data.playlistCount, "playlist") }},
				skipped {{ plural(data.skipCount, "song") }}, searched {{ plural(data.searchCount, "time") }},
				liked {{ plural(data.likedCount, "song") }} and said "not for me" to {{ plural(data.dislikedCount, "song") }}.
			</p>
		</div>

		<p class="muted">
			We store your listening history, skips, queueing, searches, recommendations shown to you,
			saved songs, likes, playlists and settings to make the app yours.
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
					<button type="button" class="delete" :disabled="deleting" @click="deleteData">
						{{ deleting ? "Deleting…" : "Delete everything" }}
					</button>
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

.story,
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

.delete {
	padding: 0.6rem 1rem;
	border-radius: $border-radius-standard;
	background: $color-accent;
	font-weight: 600;
	cursor: pointer;

	&:disabled {
		cursor: wait;
		opacity: 0.65;
	}
}
</style>
