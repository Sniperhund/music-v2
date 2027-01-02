<script setup lang="ts">
import { formatDuration, plural } from "@/utils/duration"
import { GET_FILE } from "@/utils/file"
import { clearRequestCache } from "@/utils/requestCache"
import type { Track } from "@/utils/types"
import type { ListeningHabits, ListeningRange, ListeningTotals } from "#shared/utils/listening"

// Without a user ID this is the signed-in user's own listening.
const props = defineProps<{ userId?: string }>()

interface Listening {
	// Only sent for another user.
	name?: string
	memberSince?: string
	totals: ListeningTotals
	previous: ListeningTotals | null
	timeline: Array<{ key: string; listenedSeconds: number }>
	topTracks: Array<{ track: Track; playCount: number }>
	topArtists: Array<{ artist: Artist; playCount: number }>
	habits: ListeningHabits
	// Missing until enough of the songs played have been analysed.
	sound: {
		songCount: number
		sameness: number
		signature?: Track
		oddOne?: Track
		twins: Track[]
		discovery?: Track
	} | null
	taste: Array<{ type: "like" | "dislike" | "save"; at: string; track: Track }>
	lastPlayed: { at: string; track: Track } | null
}

const RANGES: Array<{ value: ListeningRange; label: string }> = [
	{ value: "7d", label: "7 days" },
	{ value: "30d", label: "30 days" },
	{ value: "all", label: "All time" },
]
const SOURCE_LABELS: Record<ListeningHabits["sources"][number]["type"], string> = {
	album: "Albums",
	artist: "Artist pages",
	playlist: "Playlists",
	library: "Library",
	search: "Search",
	replay: "Replay",
	"recently-played": "Recently played",
	station: "Station",
	handoff: "Another device",
	party: "Parties",
	other: "Elsewhere",
}
const DEVICE_LABELS: Record<ListeningHabits["devices"][number]["type"], string> = {
	phone: "Phone",
	desktop: "Desktop",
	tv: "TV",
}
const TASTE_LABELS = { like: "Liked", dislike: "Not for me", save: "Saved" }

const range = ref<ListeningRange>("30d")
// Only fetched in the browser, which knows the listener's time zone.
const { data, status, error, refresh } = useApiFetch<Listening>(
	() => {
		const query = `range=${range.value}&utcOffsetMinutes=${-new Date().getTimezoneOffset()}`
		return props.userId ? `/admin/user/listening?id=${props.userId}&${query}` : `/user/listening?${query}`
	},
	{ server: false },
)
const { playAlbumAtIndex, countedPlays } = usePlayer()

const reload = () => {
	clearRequestCache()
	void refresh()
}
const reloadWhenVisible = () => {
	if (document.visibilityState === "visible") reload()
}
onMounted(() => {
	reload()
	document.addEventListener("visibilitychange", reloadWhenVisible)
})
onBeforeUnmount(() => document.removeEventListener("visibilitychange", reloadWhenVisible))
watch(countedPlays, reload)

const topTracks = computed(() => data.value?.topTracks.map((entry) => entry.track) ?? [])
const periodName = computed(() => (range.value === "7d" ? "7 days" : "30 days"))

const change = (now: number, before: number, format: (value: number) => string) => {
	if (now === before) return `Same as the ${periodName.value} before`
	return `${format(Math.abs(now - before))} ${now > before ? "more" : "less"} than the ${periodName.value} before`
}

const tiles = computed(() => {
	if (!data.value) return []
	const { totals, previous } = data.value
	return [
		{
			label: "Listening time",
			value: formatDuration(totals.listenedSeconds),
			detail: previous ? change(totals.listenedSeconds, previous.listenedSeconds, formatDuration) : "",
		},
		{
			label: "Plays",
			value: totals.playCount.toLocaleString("en"),
			detail: previous ? change(totals.playCount, previous.playCount, (value) => value.toLocaleString("en")) : "",
		},
		{
			label: previous ? "New songs" : "Different songs",
			value: totals.newSongs.toLocaleString("en"),
			detail: previous
				? `${plural(totals.newArtists, "new artist")}, first heard in these ${periodName.value}`
				: `By ${plural(totals.newArtists, "artist")}`,
		},
	]
})

const timeline = computed(
	() => data.value?.timeline.map(({ key, listenedSeconds }) => ({ key, value: listenedSeconds })) ?? [],
)

const sources = computed(() =>
	data.value?.habits.sources.map(({ type, count }) => ({ label: SOURCE_LABELS[type], count })) ?? [],
)
const devices = computed(() =>
	data.value?.habits.devices.map(({ type, count }) => ({ label: DEVICE_LABELS[type], count })) ?? [],
)
const endings = computed(() => [
	{ label: "Finished", count: data.value?.habits.finished ?? 0 },
	{ label: "Skipped", count: data.value?.habits.skipped ?? 0 },
])

const covered = (items: Array<{ count: number }>) => {
	const count = items.reduce((sum, item) => sum + item.count, 0)
	const total = data.value?.totals.playCount ?? 0
	return count < total ? `Based on ${count.toLocaleString("en")} of ${plural(total, "play")}.` : undefined
}

const listenerType = computed(() => {
	const hour = data.value?.habits.favouriteHour
	if (hour === null || hour === undefined) return null
	if (hour >= 5 && hour < 11) return "an early bird"
	if (hour >= 11 && hour < 17) return "a daytime listener"
	if (hour >= 17 && hour < 23) return "an evening listener"
	return "a night owl"
})

const soundRange = computed(() => {
	const sameness = data.value?.sound?.sameness ?? 0.5
	const who = props.userId ? "They" : "You"
	if (sameness >= 0.65) return `${who} stick close to one sound`
	if (sameness >= 0.45) return `${who} like a bit of variety`
	return `${who} are all over the map`
})

// Each fact is a heading, a line about it and the songs it is about.
const soundFacts = computed(() => {
	const sound = data.value?.sound
	if (!sound) return []
	const owner = props.userId ? "their" : "your"
	return [
		{ title: "Signature song", text: `Sounds the most like the rest of ${owner} listening.`, tracks: [sound.signature] },
		{ title: "Odd one out", text: `Sounds the least like everything else ${props.userId ? "they" : "you"} played.`, tracks: [sound.oddOne] },
		{ title: "Sound twins", text: "Different artists, surprisingly alike.", tracks: sound.twins },
		{ title: "Never played, sounds familiar", text: `Close to ${owner} signature song.`, tracks: [sound.discovery] },
	]
		.map((fact) => ({ ...fact, tracks: fact.tracks.filter((track): track is Track => Boolean(track)) }))
		.filter((fact) => fact.tracks.length)
})

const formatDay = (date: string) => new Date(date).toLocaleDateString("en", { month: "short", day: "numeric" })
const formatMoment = (date: string) =>
	new Date(date).toLocaleString("en", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })
const memberSince = computed(() =>
	data.value?.memberSince
		? new Date(data.value.memberSince).toLocaleDateString("en", { month: "long", year: "numeric" })
		: null,
)

const title = computed(() => {
	if (!props.userId) return "Your listening"
	return data.value?.name ? `${data.value.name}'s listening` : "Listening"
})

useHead({ title })
</script>

<template>
	<section class="listening-page">
		<header>
			<div>
				<h1>{{ title }}</h1>
				<p v-if="memberSince" class="muted">Here since {{ memberSince }}</p>
			</div>
			<div class="ranges" role="group" aria-label="Period">
				<Button
					v-for="option in RANGES"
					:key="option.value"
					:class="{ selected: range === option.value }"
					:variant="range === option.value ? 'default' : 'ghost'"
					:aria-pressed="range === option.value"
					@click="range = option.value"
				>
					{{ option.label }}
				</Button>
			</div>
		</header>

		<div v-if="!data && status === 'error'" class="panel" role="alert">
			<p>{{ error?.data?.message ?? "The listening could not be loaded." }}</p>
			<Button @click="reload">Try again</Button>
		</div>
		<p v-else-if="!data" class="panel muted" role="status">Loading…</p>
		<template v-else>
			<p v-if="!data.totals.playCount" class="panel muted">
				Nothing played in this period.<template v-if="!props.userId"> Play something and come back.</template>
			</p>
			<template v-else>
				<div class="tiles">
					<div v-for="tile in tiles" :key="tile.label" class="panel">
						<h2 class="muted">{{ tile.label }}</h2>
						<p class="value">{{ tile.value }}</p>
						<p v-if="tile.detail" class="muted">{{ tile.detail }}</p>
					</div>
				</div>

				<section class="panel">
					<h2>Listening time per {{ range === "all" ? "month" : "day" }}</h2>
					<LineChart :points="timeline" label="Listening time" :format="formatDuration" />
				</section>

				<div class="columns">
					<section class="panel">
						<h2>Songs on repeat</h2>
						<div>
							<div v-for="(entry, index) in data.topTracks" :key="entry.track._id" class="song">
								<TrackRow
									:track="entry.track"
									:index="index"
									show-image
									show-artist
									@play-album-at-index="() => playAlbumAtIndex(topTracks, index)"
								/>
								<span class="muted">{{ plural(entry.playCount, "play") }}</span>
							</div>
						</div>
					</section>
					<section class="panel">
						<h2>Top artists</h2>
						<ol>
							<li v-for="entry in data.topArtists" :key="entry.artist._id">
								<NuxtLink :to="`/artist/${entry.artist._id}`" class="artist">
									<NuxtImg :src="GET_FILE(entry.artist.file)" width="40" height="40" alt="" />
									<span>{{ entry.artist.name }}</span>
									<span class="muted">{{ plural(entry.playCount, "play") }}</span>
								</NuxtLink>
							</li>
						</ol>
					</section>
				</div>

				<section v-if="data.sound" class="panel">
					<h2>How {{ props.userId ? "their" : "your" }} music sounds</h2>
					<p>{{ soundRange }}.</p>
					<p class="muted">
						Two songs {{ props.userId ? "they" : "you" }} played are on average more alike than
						{{ Math.round(data.sound.sameness * 100) }}% of song pairs in the library. Worked out by AI from the audio of
						{{ plural(data.sound.songCount, "song") }}.
					</p>
					<div class="facts">
						<div v-for="fact in soundFacts" :key="fact.title">
							<h3>{{ fact.title }}</h3>
							<p class="muted">{{ fact.text }}</p>
							<TrackRow
								v-for="(track, index) in fact.tracks"
								:key="track._id"
								:track="track"
								:index="index"
								show-image
								show-artist
								@play-album-at-index="() => playAlbumAtIndex(fact.tracks, index)"
							/>
						</div>
					</div>
				</section>

				<section class="panel">
					<h2>How you listen</h2>
					<p v-if="listenerType" class="muted">{{ props.userId ? "They are" : "You are" }} {{ listenerType }}.</p>
					<div class="habits">
						<ListeningShares title="Where plays start" :items="sources" :note="covered(sources)" />
						<ListeningShares title="Devices" :items="devices" :note="covered(devices)" />
						<ListeningShares title="Finished or skipped" :items="endings" />
					</div>
				</section>
			</template>

			<div v-if="data.lastPlayed || data.taste.length" class="columns">
				<section v-if="data.lastPlayed" class="panel">
					<h2>Last played</h2>
					<p>
						<NuxtLink :to="`/album/${data.lastPlayed.track.album._id}`">{{ data.lastPlayed.track.name }}</NuxtLink>
					</p>
					<ArtistName :artists="data.lastPlayed.track.artists" />
					<p class="muted">{{ formatMoment(data.lastPlayed.at) }}</p>
				</section>
				<section v-if="data.taste.length" class="panel">
					<h2>Recent choices</h2>
					<ul>
						<li v-for="choice in data.taste" :key="`${choice.type}-${choice.track._id}`" class="choice">
							<NuxtLink :to="`/album/${choice.track.album._id}`">{{ choice.track.name }}</NuxtLink>
							<span class="muted">{{ TASTE_LABELS[choice.type] }} · {{ formatDay(choice.at) }}</span>
						</li>
					</ul>
				</section>
			</div>
		</template>
	</section>
</template>

<style lang="scss" scoped>
@use "@/styles/variables" as *;
@use "@/styles/util" as *;

.listening-page {
	display: flex;
	flex-direction: column;
	gap: 1rem;
	padding-bottom: 2rem;
}

header {
	display: flex;
	flex-wrap: wrap;
	justify-content: space-between;
	align-items: center;
	gap: 1rem;

	h1 {
		@include fontSize(32px);
		font-weight: 700;
	}
}

.ranges {
	display: flex;
	gap: 0.25rem;
	border: 1px solid $color-border;
	border-radius: $border-radius-standard;
	padding: 0.25rem;

	.selected {
		background: $color-accent;
	}
}

.panel {
	display: flex;
	flex-direction: column;
	gap: 0.6rem;
	min-width: 0;
	border: 1px solid $color-border;
	border-radius: $border-radius-standard;
	padding: 1.25rem;
	line-height: 1.5;

	> h2 {
		font-weight: 600;
	}

	> .button {
		align-self: flex-start;
	}
}

.muted {
	@include fontSize(14px);
	opacity: 0.65;
}

.value {
	@include fontSize(28px);
	font-weight: 700;
}

.tiles,
.columns,
.habits {
	display: grid;
	grid-auto-flow: column;
	grid-auto-columns: minmax(0, 1fr);
	gap: 1rem;
}

.facts {
	display: grid;
	grid-template-columns: repeat(2, minmax(0, 1fr));
	gap: 1rem;

	h3 {
		font-weight: 600;
	}
}

.song {
	display: grid;
	grid-template-columns: minmax(0, 1fr) auto;
	align-items: center;
	gap: 0.5rem;
}

ol,
ul {
	display: flex;
	flex-direction: column;
	gap: 0.5rem;
	list-style: none;
}

a {
	color: inherit;
	text-decoration: none;
}

.artist {
	display: grid;
	grid-template-columns: auto minmax(0, 1fr) auto;
	align-items: center;
	gap: 0.75rem;

	img {
		border-radius: $border-radius-standard;
		object-fit: cover;
	}
}

.choice {
	display: flex;
	justify-content: space-between;
	gap: 0.75rem;
}

@media (max-width: 900px) {
	.tiles,
	.columns,
	.habits {
		grid-auto-flow: row;
	}

	.facts {
		grid-template-columns: minmax(0, 1fr);
	}

	// Beside the row, the play count would squeeze out the song's name.
	.song {
		grid-template-columns: minmax(0, 1fr);
		justify-items: stretch;
		gap: 0;

		> span {
			justify-self: end;
		}
	}
}
</style>
