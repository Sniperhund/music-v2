<script setup lang="ts">
import type { Track } from "@/utils/types"
import { postActivity } from "@/utils/activity"

interface SearchResult {
	type: "track" | "album" | "artist"
	_id: string
	name: string
	file?: string
	cover?: string
	album?: { _id?: string; name?: string; file?: string; cover?: string }
	artists?: Artist[]
}

const route = useRoute()
const { currentSong, playAlbum } = usePlayer()
const query = computed(() => {
	const value = route.query.q
	const firstValue = Array.isArray(value) ? value[0] : value
	return (firstValue ?? "").trim()
})
const debouncedQuery = ref(query.value)
let debounceTimeout: ReturnType<typeof setTimeout> | undefined

watch(query, (value) => {
	clearTimeout(debounceTimeout)
	debounceTimeout = setTimeout(() => {
		debouncedQuery.value = value
		debounceTimeout = undefined
	}, 300)
})

onBeforeUnmount(() => {
	clearTimeout(debounceTimeout)
})

const { data, status, error } = await useApiFetch<SearchResult[]>("/search", {
	query: { q: debouncedQuery, limit: 9 },
	watch: [debouncedQuery],
})

const results = computed<SearchResult[]>(() => {
	const payload: any = data.value
	if (Array.isArray(payload)) return payload
	if (Array.isArray(payload?.results)) return payload.results
	if (Array.isArray(payload?.data)) return payload.data
	if (!payload || typeof payload !== "object") return []

	return (["tracks", "albums", "artists"] as const).flatMap((kind) =>
		Array.isArray(payload[kind])
			? payload[kind].map((result: SearchResult) => ({
					...result,
					type: kind.slice(0, -1) as SearchResult["type"],
				}))
			: [],
	)
})

const recentTracks = ref<Track[]>([])
const recentStorageKey = "music-v2-recently-played"

onMounted(() => {
	try {
		recentTracks.value = JSON.parse(
			window.localStorage.getItem(recentStorageKey) ?? "[]",
		) as Track[]
	} catch {
		recentTracks.value = []
	}
})

watch(currentSong, (track) => {
	if (!track || !import.meta.client) return
	const updated = [
		track,
		...recentTracks.value.filter((item) => item._id !== track._id),
	].slice(0, 9)
	recentTracks.value = updated
	window.localStorage.setItem(recentStorageKey, JSON.stringify(updated))
})

const playResult = (result: SearchResult | Track) => {
	if ("album" in result && result.album) playAlbum([result as Track])
}
// A search counts as missed when the user moves on from it without picking a result.
let search: { query: string; resultCount: number; clicked: boolean } | null = null

const recordMiss = () => {
	if (search && !search.clicked) {
		postActivity({ type: "search-miss", query: search.query, resultCount: search.resultCount })
	}
	search = null
}

const trackSearch = () => {
	const current = debouncedQuery.value
	if (!current) return recordMiss()
	if (status.value !== "success") return
	// Typing further or deleting characters refines the same search.
	const refined = search && (current.startsWith(search.query) || search.query.startsWith(current))
	if (!refined) recordMiss()
	const clicked = search?.query === current && search.clicked
	search = { query: current, resultCount: results.value.length, clicked }
}

onMounted(() => {
	watch([debouncedQuery, status, results], trackSearch, { immediate: true })
})
onBeforeUnmount(recordMiss)

const selectResult = (result: SearchResult) => {
	if (!search) return
	search.clicked = true
	postActivity({
		type: "search-click",
		query: search.query,
		resultCount: search.resultCount,
		resultType: result.type,
		resultId: result._id,
	})
}

const playSearchResult = (result: SearchResult) => {
	selectResult(result)
	playResult(result)
}
useHead({ title: computed(() => query.value ? `Search: ${query.value}` : "Search") })
</script>

<template>
	<main class="search-page">
		<h1>Search</h1>

		<p v-if="query && status === 'pending'" class="message" role="status">
			Searching…
		</p>
		<p v-else-if="query && error" class="message" role="alert">
			Search could not be loaded. Please try again.
		</p>
		<p
			v-else-if="query && status === 'success' && results.length === 0"
			class="message"
		>
			No results for “{{ query }}”.
		</p>

		<template v-if="!query || (status === 'success' && results.length === 0)">
			<h2>Recently Played</h2>
			<p v-if="recentTracks.length === 0" class="message">
				Your recently played tracks will appear here.
			</p>
		</template>

		<section
			v-if="query && results.length"
			class="results"
			aria-label="Search results"
		>
			<template
				v-for="(result, index) in results"
				:key="`${result.type}-${result._id}`"
			>
				<SearchRow
					:result="result"
					:index="index"
					@play="playSearchResult(result)"
					@open="selectResult(result)"
				/>
			</template>
		</section>

		<section
			v-else-if="recentTracks.length && (!query || status === 'success')"
			class="results"
			aria-label="Recently played tracks"
		>
			<TrackRow
				v-for="(track, index) in recentTracks"
				:key="track._id"
				:track="track"
				:index="index"
				show-image
				show-artist
				@play-album-at-index="playResult(track)"
			/>
		</section>
	</main>
</template>

<style lang="scss" scoped>
@use "@/styles/util" as *;

.search-page {
	padding-bottom: 2rem;

	h1 {
		@include fontSize(32px);
		font-weight: 700;
		margin-bottom: 1rem;
	}

	h2 {
		@include fontSize(20px);
		font-weight: 600;
		margin: 1.5rem 0 0.8rem;
	}
}

.results {
	display: flex;
	flex-direction: column;
	gap: 0.4rem;
}

.message {
	@include fontSize(14px);
	opacity: 0.65;
	margin: 0.75rem 0;
}
</style>
