<script setup lang="ts">
import type { Row } from "~/ui/Table.vue"
import type { PickContext } from "#server/utils/station"

definePageMeta({ layout: "admin", middleware: "admin" })
useHead({ title: "Station Picks" })

interface Pick {
	_id: string
	trackId: string
	selectedAt: string
	queuedAt?: string
	startedAt?: string
	listenedAt?: string
	listenedSeconds?: number
	completed?: boolean
	skippedAt?: string
	rejectedAt?: string
	discardedAt?: string
	context?: PickContext
}
interface Outcome {
	arm: string | null
	mode: string
	slot: string
	selected: number
	started: number
	completed: number
	skipped: number
	rejected: number
}

const selectedUser = ref<string>()
const result = shallowRef<{ picks: Pick[]; names: Record<string, string>; outcomes: Outcome[] } | null>(null)
const open = ref<string>()
const failed = ref(false)

const userOptions = async () =>
	(await cfetch<{ _id: string; name: string }[]>("/admin/users")).map((user) => ({ label: user.name, value: user._id }))

watch(selectedUser, async (userId) => {
	result.value = null
	failed.value = false
	open.value = undefined
	if (!userId) return
	try {
		const loaded = await cfetch<NonNullable<typeof result.value>>("/admin/audio/recommendations", { params: { userId } })
		if (selectedUser.value === userId) result.value = loaded
	} catch {
		failed.value = true
	}
})

const name = (id: string) => result.value?.names[id] ?? "Deleted track"
const number = (value: number | undefined, digits = 2) => (value === undefined ? "–" : value.toFixed(digits))
const outcome = (pick: Pick) => {
	if (pick.rejectedAt) return "Rejected"
	if (pick.skippedAt) return "Skipped"
	if (pick.completed) return "Heard fully"
	if (pick.listenedAt) return "Listened"
	if (pick.startedAt) return "Started"
	if (pick.discardedAt) return "Discarded unplayed"
	return pick.queuedAt ? "Queued" : "Selected"
}

const columns: Row[] = [
	{ name: "at", displayName: "Picked" },
	{ name: "track", displayName: "Track" },
	{ name: "slot", displayName: "Chosen as" },
	{ name: "arm", displayName: "Arm" },
	{ name: "multiplier", displayName: "Audio factor" },
	{ name: "outcome", displayName: "Outcome" },
	{ name: "action", displayName: "Details" },
]
const rows = computed(() =>
	(result.value?.picks ?? []).map((pick) => ({
		id: pick._id,
		at: new Date(pick.selectedAt).toLocaleString(),
		track: name(pick.trackId),
		slot: pick.context?.slot ?? "–",
		arm: !pick.context ? "–" : (pick.context.experiment.arm ?? pick.context.experiment.mode),
		// Worked out for every analysed song, but only used for untried and fallback picks in the audio arm.
		multiplier: !pick.context?.audio.available ? "–" : `${number(pick.context.audio.multiplier)}${pick.context.audio.applied ? "" : " (not applied)"}`,
		outcome: outcome(pick),
	})),
)

const detail = computed(() => result.value?.picks.find((pick) => pick._id === open.value))

const outcomeColumns: Row[] = [
	{ name: "mode", displayName: "Mode" },
	{ name: "arm", displayName: "Arm" },
	{ name: "slot", displayName: "Chosen as" },
	{ name: "selected", displayName: "Picked" },
	{ name: "started", displayName: "Started" },
	{ name: "completed", displayName: "Heard fully" },
	{ name: "skipped", displayName: "Skipped" },
	{ name: "rejected", displayName: "Rejected" },
]
</script>

<template>
	<section class="picks">
		<h1>Station Picks</h1>
		<Button type="link" to="/admin/audio">Back to audio analysis</Button>
		<p class="muted">
			Why each song was picked, as recorded at the time. This shows one account's listening, so look only when you need
			to.
		</p>
		<SearchSelect v-model:value="selectedUser" label="Account" :fetch-options="userOptions" />

		<p v-if="failed">The picks could not be loaded.</p>
		<p v-else-if="result && !result.picks.length">No station picks yet.</p>
		<template v-else-if="result">
			<h2>Outcomes</h2>
			<p class="muted">
				Compare the arms within “untried” and “fallback” only, where audio applies. A few dozen picks cannot show a
				reliable difference.
			</p>
			<div class="scroll">
				<Table :rows="outcomeColumns" :data="result.outcomes" />
			</div>

			<template v-if="detail">
				<h2>{{ name(detail.trackId) }}</h2>
				<Button @click="open = undefined">Close</Button>
				<p v-if="!detail.context">Picked before the reasons were recorded.</p>
				<template v-else>
					<p>
						Chosen as {{ detail.context.slot }}, from {{ detail.context.poolSize }} songs, where it had
						{{ number(detail.context.poolShare * 100) }}% of the weight. Final weight
						{{ number(detail.context.finalWeight, 4) }}.
					</p>
					<p>
						Without audio: taste {{ number(detail.context.score.taste) }}, song factor
						{{ number(detail.context.score.trackMultiplier) }}, artist factor
						{{ number(detail.context.score.artistPenalty) }}, unheard-offer factor
						{{ number(detail.context.score.ignoredMultiplier) }}, chance {{ number(detail.context.score.chance, 4) }},
						weight {{ number(detail.context.score.baseWeight, 4) }}.
					</p>
					<p>
						Mode {{ detail.context.experiment.mode
						}}{{ detail.context.experiment.override ? " (account override)" : "" }}, arm
						{{ detail.context.experiment.arm ?? "none" }}, settings version
						{{ detail.context.experiment.configVersion }}.
					</p>
					<p v-if="!detail.context.audio.available">
						No audio score: {{ detail.context.audio.error ?? detail.context.audio.fallback ?? "audio is off" }}.
					</p>
					<template v-else>
						<p>
							Audio {{ detail.context.audio.applied ? "used" : "recorded only" }}: match
							{{ number(detail.context.audio.match) }}, above {{ number((detail.context.audio.rank ?? 0) * 100, 0) }}% of
							candidates, factor {{ number(detail.context.audio.multiplier) }}.
							{{ detail.context.audio.referenceCount }} favourites available.
						</p>
						<ul>
							<li v-for="reference in detail.context.audio.references" :key="reference.trackId">
								Like {{ name(reference.trackId) }}: similarity {{ number(reference.similarity, 3) }} (closer than
								{{ number(reference.percentile * 100, 1) }}% of pairs), strength {{ number(reference.strength) }}
							</li>
							<li v-if="detail.context.audio.negative">
								Close to {{ detail.context.audio.negative.kind }} {{ name(detail.context.audio.negative.trackId) }}:
								factor {{ number(detail.context.audio.negative.factor) }}
							</li>
							<li v-if="detail.context.audio.repetition">
								Nearly the same as recent {{ name(detail.context.audio.repetition.trackId) }}: factor
								{{ number(detail.context.audio.repetition.factor) }}
							</li>
						</ul>
					</template>
				</template>
			</template>

			<h2>Latest picks</h2>
			<div class="scroll">
				<Table :rows="columns" :data="rows">
					<template #action="{ item }">
						<Button @click="open = item.id">Why</Button>
					</template>
				</Table>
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

h2 {
	@include fontSize(20px);
	font-weight: 600;
	margin: 1.5rem 0 0.5rem;
}

p,
ul {
	margin: 0.5rem 0;
}

.muted {
	color: $color-placeholder-text;
}

.scroll {
	overflow-x: auto;
}
</style>
