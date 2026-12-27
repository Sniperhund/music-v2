<script setup lang="ts">
import { fetchLyrics } from "@/utils/lyrics"
import type { Lyrics } from "@/utils/types"

const { animationDuration, offset, showScrollBar } = defineProps<{
	animationDuration: number
	offset: number
	showScrollBar: boolean
}>()

const song = useSong()
const { fullscreen } = useFullscreen()
const { secondsPlayed, refreshPosition } = usePlayer()
const debugView = useCookie("DEBUG_VIEW")
const activeHighlightLead = 0.05
const debugViewEnabled = computed(() => String(debugView.value ?? "") === "1")

// Loaded only while fullscreen is open.
const lyrics = ref<Lyrics | null>(null)

watch(
	[() => (song.value?.lyrics ? song.value._id : undefined), fullscreen],
	async ([trackId, isOpen], [previousTrackId]) => {
		if (trackId !== previousTrackId) lyrics.value = null
		if (!trackId || !isOpen) return

		let stale = false
		onWatcherCleanup(() => (stale = true))
		try {
			const result = await fetchLyrics(trackId)
			if (!stale) lyrics.value = result
		} catch {
			// Tried again the next time fullscreen opens or the song changes.
		}
	},
	{ immediate: true },
)

const parsedLyrics = computed(() => {
	if (!lyrics.value?.synced) return []

	return parseLyrics(lyrics.value.text)
})
const hasParsedLyrics = computed(() => parsedLyrics.value.length > 0)

const findLyricIndex = (time: number) => {
	if (!hasParsedLyrics.value) return -1

	const lyrics = parsedLyrics.value
	let low = 0
	let high = lyrics.length - 1
	let match = -1

	while (low <= high) {
		const middle = Math.floor((low + high) / 2)
		if (lyrics[middle]!.time <= time) {
			match = middle
			low = middle + 1
		} else {
			high = middle - 1
		}
	}

	return match
}

const activeIndex = computed(() => {
	return findLyricIndex(
		secondsPlayed.value + animationDuration + activeHighlightLead,
	)
})
const scrollActiveIndex = computed(() => {
	if (!hasParsedLyrics.value) return -1

	const time = secondsPlayed.value + animationDuration

	let index = findLyricIndex(time)
	if (index === -1 && time < parsedLyrics.value[0]!.time) index = 0

	if (index >= parsedLyrics.value.length - 1)
		index = parsedLyrics.value.length - 2
	return index
})

const height = ref<number>()
const top = ref(0)
const syncedHeight = ref<number>()
const layoutVersion = ref(0)
const lyricOffsets = ref<number[]>([])
const topFadeExtension = 75

const updateLyricsLayout = () => {
	const trackDisplay = document.querySelector(".track-display")

	if (trackDisplay) {
		height.value = trackDisplay.clientHeight
		top.value = trackDisplay.getBoundingClientRect().top
		syncedHeight.value = window.innerHeight - top.value - 100
	}

	const lines = containerRef.value?.children
	if (!lines) {
		lyricOffsets.value = []
		return
	}

	let accumulatedHeight = 0
	lyricOffsets.value = Array.from(lines, (line) => {
		const offset = accumulatedHeight
		accumulatedHeight += line.getBoundingClientRect().height
		return offset
	})
}

watch(
	fullscreen,
	async () => {
		if (fullscreen.value) refreshPosition()
		await nextTick()
		updateLyricsLayout()
		if (fullscreen.value) {
			requestAnimationFrame(() => {
				updateLyricsLayout()
				layoutVersion.value++
			})
		}
	},
	{ immediate: true },
)

onMounted(() => window.addEventListener("resize", updateLyricsLayout))
onUnmounted(() => window.removeEventListener("resize", updateLyricsLayout))

const containerRef = useTemplateRef("container-ref")
const outerRef = useTemplateRef("outer-ref")

const transformY = computed(() => {
	layoutVersion.value
	const offset = lyricOffsets.value[scrollActiveIndex.value]
	return offset === undefined ? 0 : -offset
})

watch(
	parsedLyrics,
	async () => {
		await nextTick()
		updateLyricsLayout()
		layoutVersion.value++
	},
	{ flush: "post" },
)

const manualOffset = ref(0)
const isScrolling = ref(false)

let scrollingTimeout: any = null

const onWheel = (event: WheelEvent) => {
	if (!containerRef.value || !outerRef.value) return

	if (!isScrolling.value) {
		manualOffset.value = finalTransform.value
	}

	isScrolling.value = true
	clearTimeout(scrollingTimeout)

	const delta = event.deltaY

	manualOffset.value -= delta

	const maxTranslate = finalTransform.value + offset
	const lowerViewportLimit = Math.max(
		outerRef.value.offsetHeight,
		window.innerHeight - 300,
	)
	const minTranslate = -containerRef.value.scrollHeight + lowerViewportLimit

	manualOffset.value = Math.min(
		maxTranslate,
		Math.max(minTranslate, manualOffset.value),
	)

	scrollingTimeout = setTimeout(() => (isScrolling.value = false), 3000)
}

const onLyricClick = (time: number) => {
	clearTimeout(scrollingTimeout)
	isScrolling.value = false
	secondsPlayed.value = time
}

const finalTransform = computed(() => {
	if (isScrolling.value) return manualOffset.value

	return transformY.value + offset + topFadeExtension
})
</script>

<template>
	<div
		v-if="debugViewEnabled"
		:style="[
			{
				position: 'absolute',
				top: '455px',
				width: '100px',
				height: '1px',
				backgroundColor: 'red',
				right: '900px',
			},
			{
				transform: 'translateY(20px)',
			},
		]"
	/>
	<div
		ref="outer-ref"
		v-if="lyrics?.synced && hasParsedLyrics"
		class="synced-lyrics-container"
		:style="{
			height: `${(syncedHeight ?? 0) + topFadeExtension}px`,
			marginTop: `${top - topFadeExtension}px`,
		}"
		@wheel.prevent="onWheel"
	>
		<div
			ref="container-ref"
			class="synced-lyrics"
			:style="{
				transform: `translateY(${finalTransform}px)`,
				transition: `transform ${animationDuration}s ease`,
			}"
		>
			<p
				v-for="(lyric, i) in parsedLyrics"
				:key="lyric.time"
				:class="{
					active: i == activeIndex,
					past: i < activeIndex && !isScrolling,
				}"
				@click="onLyricClick(lyric.time)"
			>
				{{ lyric.text }}
			</p>
		</div>
	</div>
	<div
		v-else-if="lyrics"
		class="lyrics"
		:style="{
			height: `${height}px`,
		}"
		:class="{ show: showScrollBar }"
	>
		<p>{{ lyrics.text }}</p>
	</div>
</template>

<style lang="scss" scoped>
@use "@/styles/util" as *;
@use "@/styles/variables" as *;

.synced-lyrics-container {
	position: relative;
	overflow: hidden;
	align-self: start;

	mask-image: linear-gradient(
		to bottom,
		transparent 0%,
		#000 15%,
		#000 calc(100% - 200px),
		transparent 100%
	);
}

.synced-lyrics {
	position: absolute;
	scrollbar-width: none;
	will-change: transform;

	top: 0;

	& > p {
		@include fontSize(40px);
		font-weight: 600;
		color: white;
		opacity: 0.4;
		margin: 0;
		padding: 10px 0;
		transition:
			opacity 0.1s ease,
			filter 0.1s ease;
		filter: blur(1.5px);

		&.active {
			opacity: 1;
			filter: initial;
		}

		&:hover {
			cursor: pointer;
			opacity: 1;
			filter: initial;
		}

		&.past {
			opacity: 0;
			filter: blur(1.5px);
			transition: opacity 0.4s ease;

			&:hover {
				cursor: default;
				opacity: 0;
				filter: blur(1.5px);
			}
		}
	}
}

.lyrics {
	overflow: hidden;

	& > p {
		height: 100%;
		overflow-y: scroll;
		white-space: pre-wrap;

		&::-webkit-scrollbar {
			width: 10px;
		}

		&::-webkit-scrollbar-thumb {
			background-color: transparent;
			border-radius: 5px;
		}
	}

	&.show > p::-webkit-scrollbar-thumb {
		background-color: $color-secondary-background;
	}
}
</style>
