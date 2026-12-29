<script setup lang="ts">
import type { Row } from "~/ui/Table.vue"
import { AUDIO_LIMITS, AUDIO_MODES, type AudioMode, type AudioSettings } from "#shared/utils/audio"

definePageMeta({ layout: "admin", middleware: "admin" })
useHead({ title: "Audio Analysis" })

interface Overview {
	counts: { tracks: number; analysed: number; jobs: Record<"pending" | "running" | "done" | "failed", number> }
	enabled: boolean
	worker: { running: boolean; host?: string; pid?: number; heartbeatAt?: string; processed?: number; failed?: number; rssMB?: number; currentTrack?: string }
	averageSeconds: number | null
	remainingMinutes: number | null
	storageBytes: number
	jobs: { trackId: string; name: string; status: string; attempts: number; error: string }[]
	model: { repo: string; revision: string; version: string; dimensions: number; threads: number; concurrency: number; idleSeconds: number }
	settings: AudioSettings
	settingsVersion: number
	overrides: { userId: string; mode: AudioMode; name: string }[]
	users: { id: string; name: string }[]
}

// Loaded in the browser only, as it changes while the worker runs.
const { data, error, refresh } = useApiFetch<Overview>("/admin/audio", { server: false })
const toast = useToast()

const reload = async () => {
	clearRequestCache()
	await refresh()
}
let timer: number | undefined
onMounted(() => (timer = window.setInterval(reload, 15_000)))
onBeforeUnmount(() => window.clearInterval(timer))

const MODE_HELP: Record<AudioMode, string> = {
	off: "The station works as it did without audio analysis.",
	compare: "Each pick uses audio or not by chance, so the two can be compared.",
	on: "Audio is used for every untried and fallback pick.",
}

const fields = Object.entries(AUDIO_LIMITS) as [keyof typeof AUDIO_LIMITS, (typeof AUDIO_LIMITS)[keyof typeof AUDIO_LIMITS]][]
const draft = ref<Record<string, string>>({})
const resetDraft = () => {
	draft.value = Object.fromEntries(fields.map(([key]) => [key, String(data.value?.settings[key] ?? "")]))
}
// Only when a setting changed, so a refresh does not undo what is being typed.
watch(() => data.value?.settingsVersion, resetDraft, { immediate: true })

const run = async (request: () => Promise<unknown>, done: string) => {
	try {
		await request()
		toast.show(done, "success")
		await reload()
	} catch (failure: any) {
		toast.show(failure?.data?.message || "That did not work", "error")
	}
}
const save = (body: Record<string, unknown>) => run(() => cfetch("/admin/audio/settings", { method: "PUT", data: body }), "Saved")
const saveSettings = () =>
	save({ settings: Object.fromEntries(fields.flatMap(([key]) => (draft.value[key]?.trim() ? [[key, Number(draft.value[key])]] : []))) })
const jobAction = (body: Record<string, unknown>) =>
	run(() => cfetch("/admin/audio/jobs", { method: "POST", data: body }), "Queued")
const reanalyzeAll = () => {
	if (window.confirm("Analyse every track again? Current results stay in use until replaced.")) void jobAction({ action: "reanalyze-all" })
}

const overrideUser = ref<string>()
const userOptions = async () => (data.value?.users ?? []).map((user) => ({ label: user.name, value: user.id }))
const addOverride = (mode: AudioMode) => {
	if (overrideUser.value) void save({ override: { userId: overrideUser.value, mode } })
}

const jobColumns: Row[] = [
	{ name: "name", displayName: "Track" },
	{ name: "status", displayName: "Status" },
	{ name: "attempts", displayName: "Attempts" },
	{ name: "error", displayName: "Last error" },
	{ name: "action", displayName: "Actions" },
]
const overrideColumns: Row[] = [
	{ name: "name", displayName: "Account" },
	{ name: "mode", displayName: "Mode" },
	{ name: "action", displayName: "Actions" },
]
</script>

<template>
	<section class="audio">
		<h1>Audio Analysis</h1>
		<div class="actions">
			<Button type="link" to="/admin/audio/similar">Similar tracks</Button>
			<Button type="link" to="/admin/audio/picks">Station picks</Button>
		</div>

		<p v-if="error">The overview could not be loaded.</p>
		<template v-else-if="data">
			<h2>Coverage</h2>
			<p>{{ data.counts.analysed }} of {{ data.counts.tracks }} tracks analysed.</p>
			<p>
				Jobs: {{ data.counts.jobs.pending }} pending, {{ data.counts.jobs.running }} running,
				{{ data.counts.jobs.done }} completed, {{ data.counts.jobs.failed }} failed.
			</p>
			<p class="muted">
				Vectors use {{ (data.storageBytes / 1024 / 1024).toFixed(2) }} MB.{{ " " }}
				<template v-if="data.averageSeconds !== null">About {{ data.averageSeconds.toFixed(1) }} s per track.{{ " " }}</template>
				<template v-if="data.remainingMinutes !== null">About {{ Math.ceil(data.remainingMinutes) }} min left.</template>
			</p>

			<h2>Worker</h2>
			<p v-if="data.worker.running">
				Running on {{ data.worker.host }} (process {{ data.worker.pid }}), {{ data.worker.rssMB }} MB.
				{{ data.worker.processed }} analysed and {{ data.worker.failed }} failed since it started.
				<template v-if="data.worker.currentTrack">Now: {{ data.worker.currentTrack }}.</template>
			</p>
			<p v-else>Not running. It starts when there is work.</p>
			<p v-if="!data.enabled" class="muted">
				Automatic processing is off on this server (NUXT_AUDIO_WORKER). Run the worker by hand.
			</p>
			<div class="actions">
				<Button :disabled="!data.counts.jobs.failed" @click="jobAction({ action: 'retry-failed' })">Retry failed</Button>
				<Button @click="reanalyzeAll">Reanalyse all</Button>
			</div>

			<div v-if="data.jobs.length" class="scroll">
				<Table :rows="jobColumns" :data="data.jobs">
					<template #action="{ item }">
						<Button v-if="item.status !== 'running'" @click="jobAction({ action: 'reanalyze', trackId: item.trackId })">
							Reanalyse
						</Button>
					</template>
				</Table>
			</div>

			<h2>Station</h2>
			<div class="actions">
				<Button
					v-for="mode in AUDIO_MODES"
					:key="mode"
					:variant="data.settings.mode === mode ? 'default' : 'ghost'"
					:aria-pressed="data.settings.mode === mode"
					@click="save({ settings: { mode } })"
				>
					{{ mode === data.settings.mode ? "✓ " : "" }}{{ mode }}
				</Button>
			</div>
			<p class="muted">{{ MODE_HELP[data.settings.mode] }} Settings version {{ data.settingsVersion }}.</p>

			<form @submit.prevent="saveSettings">
				<div v-for="[key, field] in fields" :key="key" class="field">
					<Input v-model:value="draft[key]" :name="key" :label="`${field.label} (${field.min}–${field.max})`" />
					<p class="muted">{{ field.help }}</p>
				</div>
				<div class="actions">
					<Button type="submit">Save settings</Button>
				</div>
			</form>

			<h2>Account overrides</h2>
			<SearchSelect v-model:value="overrideUser" label="Account" :fetch-options="userOptions" />
			<div class="actions">
				<Button v-for="mode in AUDIO_MODES" :key="mode" :disabled="!overrideUser" @click="addOverride(mode)">
					Set {{ mode }}
				</Button>
			</div>
			<div v-if="data.overrides.length" class="scroll">
				<Table :rows="overrideColumns" :data="data.overrides">
					<template #action="{ item }">
						<Button @click="save({ override: { userId: item.userId, mode: null } })">Remove</Button>
					</template>
				</Table>
			</div>

			<h2>Model</h2>
			<p>{{ data.model.repo }} at {{ data.model.revision.slice(0, 8) }}, {{ data.model.dimensions }} dimensions.</p>
			<p class="muted">
				Version {{ data.model.version }}. {{ data.model.threads }} thread(s), {{ data.model.concurrency }} track(s) at a
				time, stops after {{ data.model.idleSeconds }} s without work.
			</p>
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

p {
	margin: 0.4rem 0;
}

.muted {
	color: $color-placeholder-text;
}

.actions {
	display: flex;
	flex-wrap: wrap;
	gap: 0.5rem;
	margin: 0.5rem 0;
}

.field {
	margin-bottom: 0.75rem;
}

.scroll {
	overflow-x: auto;
}
</style>
