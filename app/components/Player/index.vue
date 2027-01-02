<script setup lang="tsx">
import { GET_FILE } from "@/utils/file"
import { loadLyrics, plainLyrics, prefetchLyrics } from "@/utils/lyrics"
import type { DropdownMenuItem } from "~/ui/DropdownMenu.vue"

const widthFixerRef = useTemplateRef("width-fixer-ref")
const playerRef = useTemplateRef("player-ref")

onMounted(() => {
	const resizePlayer = () => {
		if (playerRef.value && widthFixerRef.value)
			playerRef.value.style.width = `calc(${widthFixerRef.value.clientWidth}px)`
	}

	const resizeObserver = new ResizeObserver(() => {
		resizePlayer()
	})

	if (widthFixerRef.value) resizeObserver.observe(widthFixerRef.value)
	resizePlayer()
})

const song = useSong()
const toast = useToast()
const { data: user } = useApiFetch<{ role?: string }>("/user")
const { feedbackMenuItems } = useTrackFeedback()
const {
	items: verificationMenuItems,
	minorChangesModalOpen,
	minorChangesNote,
	submitMinorChanges,
	editTrackModalOpen,
} = useTrackVerification(() => song.value ?? undefined)
const {
	isPlaying,
	play,
	pause,
	next,
	prev,
	shuffle,
	repeat,
	repeatOnce,
	cycleRepeat,
	secondsPlayed,
	duration,
	volume,
} = usePlayer()
const { showRemaining, toggle: toggleTimeDisplay, format: formatTime } =
	usePlayerTimeDisplay()

const secondsPlayedFormatted = computed(() => formatTime(secondsPlayed.value))
const durationFormatted = computed(() =>
	formatTime(
		showRemaining.value
			? -(duration.value - secondsPlayed.value)
			: duration.value,
	),
)

const { open: openFullscreen } = useFullscreen()
const queueOpen = ref(false)

const prefetchSongLyrics = () => {
	if (song.value?.lyrics) void prefetchLyrics(song.value._id)
}

const copyLyrics = async (trackId: string) => {
	try {
		const lyrics = await loadLyrics(trackId)
		const text = lyrics && plainLyrics(lyrics)
		if (!text) {
			toast.show("This song has no lyrics", "error")
			return
		}
		await navigator.clipboard.writeText(text)
		toast.show("Lyrics copied", "success")
	} catch {
		toast.show("Could not copy the lyrics", "error")
	}
}

const menuItems = computed<DropdownMenuItem[][]>(() => [
	...(user.value?.role === "admin" ? verificationMenuItems.value : []),
	feedbackMenuItems(song.value?._id),
	...(song.value?.lyrics
		? [
				[
					{
						label: "Copy lyrics",
						icon: "lucide:copy",
						onSelect() {
							if (song.value) void copyLyrics(song.value._id)
						},
					},
				],
			]
		: []),
])
</script>

<template>
	<div id="width-fixer" ref="width-fixer-ref"></div>
	<article class="player" ref="player-ref" :class="{ active: song }">
		<Icon name="lucide:repeat-1" class="icon-preload" aria-hidden="true" />
		<PlayerRatingPrompt />
		<template v-if="song">
			<div class="track">
				<NuxtImg
					:src="GET_FILE(song.album.file)"
					:alt="song.name"
					:height="56"
					:width="56"
				/>

				<div class="details">
					<p>{{ song.name }}</p>
					<ArtistName :artists="song.artists" class="artists" />
				</div>
			</div>
			<div class="controls">
				<div class="btns">
					<Icon name="lucide:shuffle" @click="shuffle()" />
					<Icon name="lucide:skip-back" @click="prev()" />
					<Icon
						name="lucide:pause"
						v-if="isPlaying"
						@click="pause()"
					/>
					<Icon name="lucide:play" v-else @click="play()" />
					<Icon name="lucide:skip-forward" @click="next()" />
					<Icon
						:name="repeatOnce ? 'lucide:repeat-1' : 'lucide:repeat'"
						:class="{ repeating: repeat || repeatOnce }"
						@click="cycleRepeat()"
					/>
				</div>
				<div class="slider">
					<p @click="toggleTimeDisplay">{{ secondsPlayedFormatted }}</p>
					<RangeSlider
						:model-value="secondsPlayed"
						@update:model-value="(v) => (secondsPlayed = v ?? 0)"
						:max="duration"
						dont-update-immediately
					/>
					<p @click="toggleTimeDisplay">{{ durationFormatted }}</p>
				</div>
			</div>
			<div class="misc-btns">
				<div class="menu-slot" @pointerenter="prefetchSongLyrics">
					<DropdownMenu :items="menuItems">
						<Icon
							name="lucide:ellipsis"
							class="menu-trigger"
							aria-label="Track actions"
						/>
					</DropdownMenu>
				</div>
				<div class="volume">
					<Icon name="lucide:volume-2" />
					<RangeSlider
						class="slider"
						:model-value="volume"
						@update:model-value="
							(v) => {
								if (v !== undefined) volume = v
							}
						"
						:max="1"
						:min="0"
						:step="0.01"
					/>
				</div>
				<Icon name="lucide:list" @click="queueOpen = true" />
				<PlayerParty />
				<Icon
					name="lucide:expand"
					@pointerenter="prefetchSongLyrics"
					@click="openFullscreen()"
				/>
			</div>
		</template>
	</article>
	<PlayerQueue v-model:open="queueOpen" />
	<TrackLyricsVerificationModal
		v-model:open="minorChangesModalOpen"
		v-model:note="minorChangesNote"
		:track-name="song?.name"
		@approve-with-changes="submitMinorChanges"
	/>
	<TrackEditModal v-if="editTrackModalOpen" v-model:open="editTrackModalOpen" :track="song ?? undefined" />
	<PlayerFullscreen />
</template>

<style lang="scss" scoped>
@use "@/styles/variables" as *;
@use "@/styles/util" as *;

.icon-preload {
	display: none;
}

#width-fixer {
	width: 100%;
}

.player {
	position: fixed;
	bottom: 1rem;

	height: $player-height;

	border-radius: $border-radius-lg;
	border: 1px solid $color-border;

	background-color: $color-background;

	display: grid;
	grid-template-columns: repeat(3, 1fr);
	gap: 1rem;

	padding: 0.5rem 2rem;

	transform: translateY(150%);
	transition: transform 0.2s ease-out;

	&.active {
		transform: translateY(0);
	}

	// Without a song the player is slid 150% down; this keeps the prompt where the player would rest.
	&:not(.active) :deep(.rating-prompt) {
		bottom: 150%;
	}

	span {
		font-size: 24px;
		cursor: pointer;
		transition: color 0.2s ease;
	}
}

.track,
.controls,
.misc-btns,
.controls {
	display: flex;
	width: 100%;
	gap: 0.5rem;
	align-items: center;
}

.track {
	.details {
		display: flex;
		flex-direction: column;
		width: 100%;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		line-height: 1.375;
	}

	img {
		height: 100%;
		border-radius: $border-radius-standard;
	}
}

.controls {
	flex-direction: column;
	justify-content: center;

	align-items: flex-start;

	.btns,
	.slider {
		display: flex;
		justify-content: center;
		width: 100%;
	}

	.btns {
		gap: 1rem;
	}

	.slider {
		gap: 12px;
		align-items: center;

		& p {
			@include fontSize(15px);
			opacity: 0.8;
		}
	}

	.repeating {
		color: $color-accent;
	}
}

.misc-btns {
	justify-content: end;

	.menu-slot {
		display: flex;
		align-items: center;
		justify-content: center;
		padding-inline: 1.5rem;
	}

	.menu-trigger {
		font-size: 18px;
		display: flex;
		justify-content: center;
	}

	.volume {
		min-width: 100px;
		max-width: 150px;

		display: flex;
		gap: 0.5rem;

		span {
			font-size: 18px;
		}

		.slider {
			flex: 1;
		}
	}
}
</style>
