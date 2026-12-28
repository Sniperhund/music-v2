<script setup lang="ts">
import { cfetch } from "@/utils/cfetch"
import { clearRequestCache } from "@/utils/requestCache"
import { GET_AUDIO_FILE } from "@/utils/file"
import { RATING_KINDS, SKIPPED_RATING, type ListeningRatingChanges, type ListeningRatings, type ListeningTestView, type RatingKind } from "#shared/utils/listening-test"

definePageMeta({ layout: "admin", middleware: "admin" })
useHead({ title: "Listening Test" })

// Deep, so a rating shows as soon as it is changed in place. Loaded in the browser only: the server
// would draw the first song while the browser resumes on a later one.
const { data: test, error } = useApiFetch<ListeningTestView | null>("/admin/listening-test", { deep: true, server: false })
const { show } = useToast()
const { pause } = usePlayer()

const LABELS: Record<RatingKind, { title: string; question: string }> = {
	similarity: { title: "Audio similarity", question: "How similar does it sound to the first song?" },
	recommendation: { title: "Recommendation", question: "How good a suggestion is it for someone who likes the first song?" },
}

const isRated = (ratings: ListeningRatings) => RATING_KINDS.every((kind) => ratings[kind] !== undefined)

const current = ref(0)
// Picks up where the last visit stopped.
watch(
	test,
	(value, previous) => {
		if (!value || previous) return
		current.value = Math.max(0, value.seeds.findIndex((seed) => seed.candidates.some((candidate) => !isRated(candidate.ratings))))
	},
	{ immediate: true },
)

const seed = computed(() => test.value?.seeds[current.value])
const candidates = computed(() => test.value?.seeds.flatMap((entry) => entry.candidates) ?? [])
const rated = computed(() => candidates.value.filter((candidate) => isRated(candidate.ratings)).length)

// Saves in order, so a later answer is never overtaken by an earlier one.
let saving: Promise<unknown> = Promise.resolve()
const save = (candidate: ListeningTestView["seeds"][number]["candidates"][number], changes: ListeningRatingChanges) => {
	const seedId = seed.value!.track._id
	const previous = { ...candidate.ratings }
	candidate.ratings = Object.fromEntries(
		Object.entries({ ...candidate.ratings, ...changes }).filter(([, value]) => value !== null),
	)
	saving = saving.then(async () => {
		try {
			await cfetch("/admin/listening-test/rating", {
				method: "PUT",
				data: { seedId, candidateId: candidate._id, ...changes },
			})
			clearRequestCache()
		} catch {
			candidate.ratings = previous
			show("That rating could not be saved.", "error")
		}
	})
}

// Choosing the current answer again clears it.
const rate = (candidate: Parameters<typeof save>[0], kind: RatingKind, value: number) =>
	save(candidate, { [kind]: candidate.ratings[kind] === value ? null : value })

// What is being typed, by "seedId:candidateId", until it is saved.
const drafts = reactive(new Map<string, string>())
const draftKey = (candidate: Parameters<typeof save>[0]) => `${seed.value!.track._id}:${candidate._id}`
const saveComment = (candidate: Parameters<typeof save>[0]) => {
	const comment = drafts.get(draftKey(candidate))
	if (comment !== undefined && comment !== (candidate.ratings.comment ?? "")) save(candidate, { comment })
}

// One thing plays at a time. These are plain audio elements, so nothing here counts as listening.
const playOnly = (event: Event) => {
	pause()
	for (const audio of document.querySelectorAll<HTMLAudioElement>(".listening-test audio")) {
		if (audio !== event.target) audio.pause()
	}
}
</script>

<template>
	<section class="listening-test">
		<h1>Listening Test</h1>

		<p v-if="error" class="muted">The listening test could not be loaded.</p>
		<p v-else-if="test === null" class="muted">No listening test has been prepared.</p>

		<template v-else-if="test && seed">
			<p class="muted">
				Listen to the first song, then rate each candidate from 1 (poor) to 5 (excellent).
				The two ratings are independent. Skip one if you cannot judge it. Everything saves as you go.
			</p>

			<div class="toolbar">
				<Button :disabled="current === 0" @click="current--">Previous</Button>
				<Button :disabled="current === test.seeds.length - 1" @click="current++">Next song</Button>
				<span class="muted">Song {{ current + 1 }} of {{ test.seeds.length }} · {{ rated }} of {{ candidates.length }} candidates rated</span>
				<Button type="link" to="/admin/listening-test/results">Results</Button>
			</div>

			<div :key="seed.track._id">
				<div class="panel seed">
					<p class="muted">First song</p>
					<h2>{{ seed.track.name }}</h2>
					<p class="muted">{{ seed.track.artists.join(", ") }}</p>
					<audio controls preload="metadata" :src="GET_AUDIO_FILE(seed.track.fileDir)" @play="playOnly" @keydown.stop />
				</div>

				<article v-for="(candidate, index) in seed.candidates" :key="candidate._id" class="panel">
					<h3>{{ index + 1 }}. {{ candidate.name }}</h3>
					<p class="muted">{{ candidate.artists.join(", ") }}</p>
					<audio controls preload="none" :src="GET_AUDIO_FILE(candidate.fileDir)" @play="playOnly" @keydown.stop />

					<div v-for="kind in RATING_KINDS" :key="kind" class="rating" role="group" :aria-label="LABELS[kind].title">
						<p>
							<strong>{{ LABELS[kind].title }}</strong>
							<span class="muted">{{ LABELS[kind].question }}</span>
						</p>
						<Button
							v-for="value in 5"
							:key="value"
							:class="{ selected: candidate.ratings[kind] === value }"
							:aria-pressed="candidate.ratings[kind] === value"
							@click="rate(candidate, kind, value)"
						>
							{{ value }}
						</Button>
						<Button
							:class="{ selected: candidate.ratings[kind] === SKIPPED_RATING }"
							:aria-pressed="candidate.ratings[kind] === SKIPPED_RATING"
							@click="rate(candidate, kind, SKIPPED_RATING)"
						>
							Skip
						</Button>
					</div>

					<Input
						:value="drafts.get(draftKey(candidate)) ?? candidate.ratings.comment ?? ''"
						placeholder="Comment (optional)"
						full
						@update:value="(value) => drafts.set(draftKey(candidate), String(value ?? ''))"
						@blur="saveComment(candidate)"
					/>
				</article>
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

h2,
h3 {
	@include fontSize(18px);
	font-weight: 600;
}

.muted {
	color: $color-placeholder-text;
}

.toolbar,
.rating {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 0.5rem;
}

.toolbar {
	margin: 1rem 0;
}

.panel {
	display: flex;
	flex-direction: column;
	align-items: flex-start;
	gap: 0.6rem;
	padding: 1rem 1.25rem;
	margin-bottom: 0.75rem;
	border: 1px solid $color-border;
	border-radius: $border-radius-standard;
}

.seed {
	border-color: $color-accent;
}

.rating p {
	flex-basis: 100%;

	span {
		margin-left: 0.5rem;
	}
}

.rating .selected {
	background-color: $color-accent;
}
</style>
