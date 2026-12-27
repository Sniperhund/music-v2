<script setup lang="ts">
import type { DropdownMenuItem } from "~/ui/DropdownMenu.vue"

interface TrackRowProps {
	track?: Track
	entity?: {
		type: "album" | "artist"
		_id: string
		name: string
		file?: string
		cover?: string
		artists?: Artist[]
	}
	index: number
	extendedInfo?: boolean
	showImage?: boolean
	showArtist?: boolean
	queueMode?: boolean
	showVerificationIssues?: boolean
}

const props = defineProps<TrackRowProps>()
const emit = defineEmits<{
	(e: "playAlbumAtIndex"): void
	(e: "removeFromLibrary", track: Track): void
}>()
const route = useRoute()

const hovering = ref(false)
const isAdmin = useIsAdmin()
const { playAlbum, addToFrontOfQueue, addToQueue, refreshStation } = usePlayer()
const toast = useToast()
const { data: playlistsData } = useApiFetch<import("@/utils/types").Playlist[]>("/user/playlists")
const playlists = computed(() => playlistsData.value ?? [])
const createPlaylistModalOpen = ref(false)
const newPlaylistName = ref("")
const creatingPlaylist = ref(false)
const createPlaylistError = ref("")

const addTrackToPlaylist = async (playlistId: string, playlistName: string) => {
	if (!props.track) return
	try {
		await $fetch(`/api/user/playlists/${playlistId}/tracks`, {
			method: "POST",
			body: { trackId: props.track._id },
		})
		toast.show(`Added to ${playlistName}`)
		refreshStation()
	} catch {
		toast.show("Could not add song to playlist")
	}
}

const createPlaylistAndAddTrack = async () => {
	if (!props.track) return
	newPlaylistName.value = ""
	createPlaylistError.value = ""
	createPlaylistModalOpen.value = true
}

const submitNewPlaylist = async () => {
	if (!props.track || creatingPlaylist.value) return
	const name = newPlaylistName.value.trim()
	if (!name) return
	creatingPlaylist.value = true
	try {
		const playlist = await $fetch<{ _id: string; name: string }>("/api/user/playlists", {
			method: "POST",
			body: { name },
		})
		await addTrackToPlaylist(playlist._id, playlist.name)
		await refreshNuxtData("/api/user/playlists")
		createPlaylistModalOpen.value = false
	} catch (error: any) {
		createPlaylistError.value = error?.data?.message ?? "Could not create playlist."
	} finally {
		creatingPlaylist.value = false
	}
}
const { isSaved, toggleSaved } = useTrackLibrary(() =>
	props.queueMode ? undefined : props.track?._id,
)
const { isDisliked, toggleDisliked } = useDislikedTracks()
const {
	items: verificationMenuItems,
	minorChangesModalOpen,
	minorChangesNote,
	submitMinorChanges,
	editTrackModalOpen,
} = useTrackVerification(() => props.track)

const dropdownMenuItems = computed<DropdownMenuItem[][]>(() => [
	...verificationMenuItems.value,
	[
		{
			label: "Play only this",
			icon: "lucide:play",
			onSelect() {
				if (props.track) playAlbum([props.track])
			},
		},
		{
			label: "Play next",
			icon: "lucide:list-start",
			onSelect() {
				if (!props.track) return
				addToFrontOfQueue(props.track)
				toast.show("Playing next")
			},
		},
		{
			label: "Add to queue",
			icon: "lucide:list-end",
			onSelect() {
				if (!props.track) return
				addToQueue(props.track)
				toast.show("Added to queue")
			},
		},
	],
	[
		{
			label:
				isSaved.value === null
					? "Checking Library…"
					: isSaved.value
						? "Remove from Library"
						: "Save to Library",
			icon: isSaved.value ? "lucide:bookmark-minus" : "lucide:bookmark-plus",
			async onSelect() {
				const removed = await toggleSaved()
				if (removed && props.track) emit("removeFromLibrary", props.track)
			},
		},
		{
			label: isDisliked(props.track?._id) ? "Undo not for me" : "Not for me",
			icon: isDisliked(props.track?._id) ? "lucide:thumbs-up" : "lucide:thumbs-down",
			onSelect() {
				if (props.track) void toggleDisliked(props.track._id)
			},
		},
		{
			label: "Add to playlist",
			icon: "lucide:list-plus",
			children: [
				{
					label: "New Playlist",
					icon: "lucide:plus",
					onSelect: createPlaylistAndAddTrack,
				},
				...playlists.value.map((playlist) => ({
					label: playlist.name,
					icon: "lucide:list-music",
					onSelect: () => addTrackToPlaylist(playlist._id, playlist.name),
				})),
			],
		},
	],
	[
		{
			label: "Go to artist",
			icon: "lucide:user-round",
			onSelect() {
				const artist = props.track?.artists[0]
				if (artist) navigateTo(`/artist/${artist._id}`)
			},
		},
		{
			label: "Go to album",
			icon: "lucide:disc-3",
			onSelect() {
				if (props.track) navigateTo(`/album/${props.track.album._id}`)
			},
		},
	],
	[
		{
			label: "Copy track ID",
			icon: "lucide:copy",
			async onSelect() {
				if (!props.track) return
				await navigator.clipboard.writeText(props.track._id)
				toast.show("Track ID copied")
			},
		},
	],
])

const visibleDropdownMenuItems = computed(() =>
	dropdownMenuItems.value.map((group) =>
		group.filter(
			(item) => !(item.label === "Go to album" && route.path.startsWith("/album/")),
		),
	),
)

const durationFormatted = computed(() => {
	if (!props.track) return ""
	return new Date(props.track.durationInSeconds * 1000)
		.toISOString()
		.slice(14, 19)
})

const artworkSrc = computed(() => {
	if (props.track) return GET_FILE(props.track.album.file)
	const file = props.entity?.file ?? props.entity?.cover
	return file ? GET_FILE(file) : undefined
})

const verificationBadge = computed<"verified" | "partial" | "no-lyrics" | null>(() => {
	const track = props.track
	if (!track || !isAdmin.value) return null
	const instrumental = track.verification?.lyrics === "instrumental"
	if (!instrumental && !track.lyrics) return "no-lyrics"
	const songApproved = track.verification?.song === "approved"
	const lyricsStatus = track.verification?.lyrics
	const lyricsApproved = lyricsStatus === "approved"
	const hasApprovedFeature = songApproved || (!instrumental && (lyricsApproved || lyricsStatus === "approved-with-changes"))
	if (songApproved && (instrumental || lyricsApproved)) return "verified"
	return hasApprovedFeature ? "partial" : null
})

const remainingVerificationIssues = computed(() => {
	const track = props.track
	if (!track || !isAdmin.value) return []
	const issues: string[] = []
	const songStatus = track.verification?.song ?? "undecided"
	const lyricsStatus = track.verification?.lyrics ?? "undecided"
	const instrumental = track.verification?.lyrics === "instrumental"
	const hasLyrics = !instrumental && Boolean(track.lyrics)
	if (songStatus !== "approved") {
		issues.push(songStatus === "denied" ? "Track denied" : "Track not approved")
	}
	if (!hasLyrics && !instrumental) {
		issues.push("Lyrics missing")
	} else if (hasLyrics && lyricsStatus !== "approved") {
		issues.push(
			lyricsStatus === "denied"
				? "Lyrics denied"
				: lyricsStatus === "approved-with-changes"
					? "Lyrics need minor changes"
					: "Lyrics not reviewed",
		)
	}
	const albumStatus = track.album.verification ?? "undecided"
	if (albumStatus !== "approved") {
		issues.push(albumStatus === "denied" ? "Album denied" : "Album not approved")
	}
	return issues
})

const verificationTooltip = computed(() => remainingVerificationIssues.value.join(" · ") || undefined)
</script>

<template>
	<article
		class="track"
		:class="{
			extended: props.extendedInfo,
			odd: props.index % 2 == 1,
			image: props.showImage,
			queue: props.queueMode,
		}"
		:title="verificationTooltip"
		@mouseenter="hovering = true"
		@mouseleave="hovering = false"
	>
		<div class="index" :class="{ hovering }">
			<template v-if="props.showImage">
				<Icon
					v-if="props.track"
					name="lucide:play"
					class="play-icon"
					@click="emit('playAlbumAtIndex')"
				/>
				<!-- Keep the existing TrackRow artwork dimensions unchanged. -->
				<NuxtImg
					v-if="artworkSrc"
					:src="artworkSrc"
					width="40"
					height="40"
					placeholder
				/>
			</template>
			<template v-else>
				<Icon
					v-if="hovering"
					name="lucide:play"
					class="play-icon inline"
					@click="emit('playAlbumAtIndex')"
				/>
				<p v-else>{{ props.index + 1 }}</p>
			</template>
		</div>

		<div v-if="props.track" class="track-title">
			<div class="track-title-content">
				<p>{{ props.track.name }}</p>
				<ArtistName
					v-if="props.showArtist"
					:artists="props.track.artists"
					class="subtitle"
				/>
				<span v-if="props.showVerificationIssues && remainingVerificationIssues.length" class="verification-issues">
					Remaining issues: {{ remainingVerificationIssues.join(" · ") }}
				</span>
			</div>
			<Icon
				v-if="verificationBadge"
				:name="verificationBadge === 'no-lyrics' ? 'lucide:file-question' : 'lucide:badge-check'"
				:class="['verified-icon', verificationBadge]"
				:aria-label="verificationBadge === 'verified' ? 'Track and lyrics verified' : verificationBadge === 'no-lyrics' ? 'No lyrics' : verificationTooltip"
				:title="verificationBadge === 'verified' ? 'Track and lyrics verified' : verificationBadge === 'no-lyrics' ? 'No lyrics' : verificationTooltip"
			/>
		</div>
		<NuxtLink
			v-else-if="props.entity"
			:to="`/${props.entity.type}/${props.entity._id}`"
		>
			{{ props.entity.name }}
		</NuxtLink>

		<template v-if="props.track && props.extendedInfo">
			<ArtistName :artists="props.track.artists" class="artists" />
			<NuxtLink :to="`/album/${props.track.album._id}`">
				<p>{{ props.track.album.name }}</p>
			</NuxtLink>
		</template>
		<template v-else-if="props.entity">
			<ArtistName
				v-if="props.entity.type === 'album' && props.entity.artists?.length"
				:artists="props.entity.artists"
				class="artists"
			/>
			<span v-else />
			<p>{{ props.entity.type }}</p>
		</template>

		<p v-if="props.track">{{ durationFormatted }}</p>

		<Icon
			v-if="props.queueMode"
			name="lucide:grip-vertical"
			class="queue-handle"
			aria-hidden="true"
		/>
		<DropdownMenu v-else-if="props.track" :items="visibleDropdownMenuItems">
			<Icon name="lucide:ellipsis" class="dropdown-icon" />
		</DropdownMenu>
		<Modal v-model:open="createPlaylistModalOpen">
			<form class="create-playlist-form" @submit.prevent="submitNewPlaylist">
				<h2>Create playlist</h2>
				<Input v-model:value="newPlaylistName" placeholder="Playlist name" required />
				<p v-if="createPlaylistError" class="create-playlist-error" role="alert">
					{{ createPlaylistError }}
				</p>
				<div class="create-playlist-actions">
					<Button variant="ghost" @click="createPlaylistModalOpen = false">
						Cancel
					</Button>
					<button class="create-submit" type="submit" :disabled="creatingPlaylist">
						{{ creatingPlaylist ? "Creating…" : "Create" }}
					</button>
				</div>
			</form>
		</Modal>
		<TrackLyricsVerificationModal
			v-model:open="minorChangesModalOpen"
			v-model:note="minorChangesNote"
			@approve-with-changes="submitMinorChanges"
		/>
		<TrackEditModal v-if="editTrackModalOpen" v-model:open="editTrackModalOpen" :track="props.track" />
	</article>
</template>

<style lang="scss" scoped>
@use "@/styles/variables" as *;
@use "@/styles/util" as *;
@use "sass:color";

.track {
	display: grid;
	grid-template-columns: 40px 1fr 50px 30px;
	gap: 0.5rem;
	align-items: center;
	padding: 0.6rem 1rem;
	border-radius: $border-radius-standard;
	background-color: $color-background;
	line-height: 1;

	&.odd {
		background-color: color.adjust($color-background, $lightness: 3%);
	}

	&:hover {
		background-color: color.adjust($color-background, $lightness: 5%);
	}

	&.extended {
		grid-template-columns: 40px 2fr 1fr 1fr 50px 30px;
	}

	&.image {
		grid-template-columns: 40px 1fr 50px 30px;
		padding: 0.45rem 1rem;

		.index {
			height: 40px;
		}
	}

	&.queue {
		cursor: grab;
	}

	p,
	> a {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	> a {
		color: inherit;
		text-decoration: none;
	}
}

.create-playlist-form {
	display: flex;
	flex-direction: column;
	gap: 1rem;

	h2 {
		font-size: 1.1rem;
		font-weight: 600;
	}
}

.create-playlist-actions {
	display: flex;
	justify-content: flex-end;
	gap: 0.5rem;
}

.create-submit {
	padding: 0.6rem 1rem;
	border-radius: $border-radius-standard;
	background: $color-button;
	font-weight: 600;
	cursor: pointer;

	&:disabled {
		cursor: wait;
		opacity: 0.65;
	}
}

.create-playlist-error {
	color: #ff7676;
}

.index {
	display: flex;
	justify-content: center;
	align-items: center;
	font-size: 20px;
	height: 20px;
	position: relative;
	cursor: pointer;

	img {
		border-radius: $border-radius-standard;
	}

	.play-icon {
		position: absolute;
		top: 50%;
		left: 50%;
		transform: translate(-50%, -50%);
		opacity: 0;
		z-index: 1;
		font-size: 24px;
	}

	.play-icon.inline {
		position: static;
		transform: none;
		opacity: 1;
	}

	img,
	.play-icon {
		transition: opacity 0.15s ease;
	}

	&.hovering {
		img {
			opacity: 0.4;
		}

		.play-icon {
			opacity: 1;
		}
	}
}

.artists {
	opacity: 1;
}

.track-title {
	display: flex;
	align-items: center;
	gap: 0.4rem;
	min-width: 0;

	.track-title-content {
		min-width: 0;
	}

	p {
		min-width: 0;
	}
}

.subtitle {
	margin-top: 0.3rem;
	font-size: 0.8em;
}

.verification-issues {
	font-size: 0.8em;
	line-height: 1.2;
	opacity: 0.72;
}

.verified-icon {
	flex: 0 0 auto;
	color: #68d391;

	&.partial {
		color: #f6c453;
	}

	&.no-lyrics {
		color: #f6c453;
	}
}

.dropdown-icon {
	font-size: 20px;
	cursor: pointer;
}

.queue-handle {
	opacity: 0.5;
	cursor: grab;
}
</style>
