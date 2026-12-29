<script setup lang="ts">
import type { Row } from "~/ui/Table.vue"
import { GET_AUDIO_FILE } from "~/utils/file"

definePageMeta({ layout: "admin", middleware: "admin" })
useHead({ title: "Similar Tracks" })

interface AnalysedTrack {
	id: string
	name: string
	artists: string
	fileDir: string
}
type Neighbour = AnalysedTrack & { similarity: number; percentile: number }

const selected = ref<string>()
const tracks = shallowRef<AnalysedTrack[]>([])
const neighbours = shallowRef<Neighbour[] | null>(null)
const failed = ref(false)

const load = async () => {
	if (!tracks.value.length) tracks.value = (await cfetch<{ tracks: AnalysedTrack[] }>("/admin/audio/tracks")).tracks
	return tracks.value
}
const options = async () =>
	(await load()).map((track) => ({ label: `${track.name} — ${track.artists}`, value: track.id }))

const chosen = computed(() => tracks.value.find((track) => track.id === selected.value))
watch(selected, async (trackId) => {
	neighbours.value = null
	failed.value = false
	if (!trackId) return
	try {
		const result = await cfetch<{ neighbours: Neighbour[] }>("/admin/audio/tracks", { params: { trackId } })
		if (selected.value === trackId) neighbours.value = result.neighbours
	} catch {
		failed.value = true
	}
})

const columns: Row[] = [
	{ name: "name", displayName: "Track" },
	{ name: "artists", displayName: "Artists" },
	{ name: "similarity", displayName: "Similarity" },
	{ name: "percentile", displayName: "Closer than" },
	{ name: "fileDir", displayName: "Listen", type: "audio" },
]
const rows = computed(() =>
	(neighbours.value ?? []).map((entry) => ({
		...entry,
		similarity: entry.similarity.toFixed(3),
		percentile: `${(entry.percentile * 100).toFixed(1)}% of pairs`,
	})),
)
const mediaBaseUrl = useRuntimeConfig().public.mediaBaseUrl
</script>

<template>
	<section class="similar">
		<h1>Similar Tracks</h1>
		<Button type="link" to="/admin/audio">Back to audio analysis</Button>
		<p class="muted">
			Similarity is the cosine of two tracks' vectors after the catalogue's average is taken away: 1 is the same, 0 is
			unrelated. It says how alike they sound to the model, not whether one is a good next song.
		</p>
		<SearchSelect v-model:value="selected" label="Track" :fetch-options="options" />

		<template v-if="chosen">
			<audio controls :src="GET_AUDIO_FILE(chosen.fileDir, mediaBaseUrl)" />
			<p v-if="failed">The neighbours could not be loaded.</p>
			<div v-else-if="neighbours" class="scroll">
				<Table :rows="columns" :data="rows" />
			</div>
		</template>
	</section>
</template>

<style lang="scss" scoped>
@use "@/styles/util" as *;
@use "@/styles/variables" as *;

h1 {
	@include fontSize(32px);
	font-weight: 700;
	margin-bottom: 0.75rem;
}

p {
	margin: 0.5rem 0;
}

audio {
	margin: 0.75rem 0;
}

.muted {
	color: $color-placeholder-text;
}

.scroll {
	overflow-x: auto;
}
</style>
