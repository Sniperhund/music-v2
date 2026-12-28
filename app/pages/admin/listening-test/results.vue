<script setup lang="ts">
import type { Row } from "~/ui/Table.vue"
import { RATING_KINDS, type ListeningRatings, type ListeningTestTrack, type RatingKind } from "#shared/utils/listening-test"
import type { summarizeListeningTest } from "#server/utils/listening-test-results"

definePageMeta({ layout: "admin", middleware: "admin" })
useHead({ title: "Listening Test Results" })

type Results =
	| { complete: false; songsLeft: number; rated: number; total: number }
	| ({ complete: true; rated: number; total: number; tracks: Record<string, ListeningTestTrack> } & ReturnType<typeof summarizeListeningTest>)

const { data: results, error } = useApiFetch<Results | null>("/admin/listening-test/results")

const TITLES: Record<RatingKind, string> = { similarity: "Audio similarity", recommendation: "Recommendation quality" }

const number = (value: number | null) => (value === null ? "–" : value.toFixed(2))
const signed = (value: number) => `${value >= 0 ? "+" : ""}${value.toFixed(2)}`

const summaryColumns: Row[] = [
	{ name: "model", displayName: "Model" },
	{ name: "candidates", displayName: "Candidates" },
	{ name: "mean", displayName: "Average (95% range)" },
	{ name: "versus", displayName: "Against current station (95% range)" },
	{ name: "agreement", displayName: "Agrees with your ordering" },
	{ name: "unrelated", displayName: "Other artists" },
	{ name: "otherGenre", displayName: "Other genres" },
	{ name: "onlyOwn", displayName: "Only this model's" },
	{ name: "distribution", displayName: "1 · 2 · 3 · 4 · 5 (skipped)" },
]

const finished = computed(() => (results.value?.complete ? results.value : null))

const summaryRows = (kind: RatingKind) =>
	finished.value!.models.map((model) => {
		const rating = model.ratings[kind]
		const versus = rating.versusBaseline
		return {
			model: model.label,
			candidates: model.candidates,
			mean: rating.range
				? `${number(rating.mean)} (${number(rating.range.low)} to ${number(rating.range.high)})`
				: number(rating.mean),
			versus: versus ? `${signed(versus.difference)} (${signed(versus.low)} to ${signed(versus.high)})` : "–",
			agreement: number(rating.agreement),
			unrelated: number(rating.unrelatedArtist),
			otherGenre: number(rating.otherGenre),
			onlyOwn: number(rating.onlyOwn),
			distribution: `${rating.distribution.join(" · ")} (${rating.skipped})`,
		}
	})

const modelColumns = (heading: string): Row[] => [
	{ name: "label", displayName: heading },
	...finished.value!.models.map((model) => ({ name: model.key, displayName: model.label })),
]

const genreRows = (kind: RatingKind) =>
	finished.value!.genres.map((genre, index) => ({
		label: genre,
		...Object.fromEntries(finished.value!.models.map((model) => [model.key, number(model.ratings[kind].byGenre[index] ?? null)])),
	}))

const overlapRows = computed(() =>
	finished.value!.models.map((model, row) => ({
		label: model.label,
		...Object.fromEntries(finished.value!.models.map((other, column) => [other.key, `${Math.round(finished.value!.overlap[row]![column]! * 100)}%`])),
	})),
)

const describe = (example: { seedId: string; candidateId: string; ratings: ListeningRatings }) => {
	const name = (id: string) => {
		const track = finished.value!.tracks[id]!
		return `${track.name} (${track.artists.join(", ")})`
	}
	const { similarity, recommendation, comment } = example.ratings
	return `${name(example.seedId)} → ${name(example.candidateId)}: similarity ${similarity || "–"}, recommendation ${recommendation || "–"}${comment ? `. “${comment}”` : ""}`
}
</script>

<template>
	<section class="listening-results">
		<h1>Listening Test Results</h1>
		<Button type="link" to="/admin/listening-test">Back to the test</Button>

		<p v-if="error">The results could not be loaded.</p>
		<p v-else-if="results === null">No listening test has been prepared.</p>
		<p v-else-if="results && !results.complete">
			About {{ results.songsLeft }} more {{ results.songsLeft === 1 ? "song" : "songs" }} to rate, going in order. You have rated
			{{ results.rated }} candidates. Models stay hidden until then.
		</p>

		<template v-else-if="finished">
			<p v-if="finished.rated < finished.total">
				Based on {{ finished.rated }} of {{ finished.total }} candidates, so only large differences (well over
				a point) mean much. Anything you rate from now on is less blind, as you have seen the models.
			</p>
			<p class="muted">
				Averages give each first song the same weight. “Agrees with your ordering” uses every rated pair, so it
				does not depend on how many candidates a model supplied: 1 is perfect, 0 is chance. A range that includes
				0 means the difference may be luck. The highest number is not automatically the right choice.
			</p>

			<template v-for="kind in RATING_KINDS" :key="kind">
				<h2>{{ TITLES[kind] }}</h2>
				<div class="scroll">
					<Table :rows="summaryColumns" :data="summaryRows(kind)" />
				</div>
				<h3>By the first song's genre</h3>
				<div class="scroll">
					<Table :rows="modelColumns('Genre')" :data="genreRows(kind)" />
				</div>
			</template>

			<h2>Candidates in common</h2>
			<div class="scroll">
				<Table :rows="modelColumns('Model')" :data="overlapRows" />
			</div>

			<h2>Models</h2>
			<article v-for="model in finished.models" :key="model.key">
				<h3>{{ model.label }}</h3>
				<p class="muted">{{ model.notes }}</p>
				<p>Best</p>
				<ul>
					<li v-for="example in model.best" :key="example.seedId + example.candidateId">{{ describe(example) }}</li>
				</ul>
				<p>Worst</p>
				<ul>
					<li v-for="example in model.worst" :key="example.seedId + example.candidateId">{{ describe(example) }}</li>
				</ul>
			</article>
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

h2 {
	@include fontSize(20px);
	font-weight: 600;
	margin: 1.5rem 0 0.5rem;
}

h3 {
	@include fontSize(16px);
	font-weight: 600;
	margin: 1rem 0 0.25rem;
}

p {
	margin: 0.5rem 0;
}

.muted {
	color: $color-placeholder-text;
}

.scroll {
	overflow-x: auto;
}
</style>
