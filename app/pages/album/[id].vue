<script setup lang="ts">
import { GET_FILE } from "@/utils/file"
import { formatAlbumVerificationTooltip, getAlbumVerificationState } from "@/utils/albumVerification"

const route = useRoute()
const id = computed(() => route.params.id)

const { data: albumData } = await useApiFetch<Album>(`/albums/${id.value}`)

const primaryArtist = computed(() => albumData.value?.artists?.[0])
const { data: moreAlbumsData } = await useApiFetch<Album[]>(
	computed(() => `/artists/${primaryArtist.value?._id ?? ""}/albums`),
)
const moreAlbums = computed(
	() => moreAlbumsData.value?.filter((album) => album._id !== albumData.value?._id) ?? [],
)

const { data: tracksData } = await useApiFetch<Track[]>(
	`/albums/${id.value}/tracks`,
)
const tracks = computed(() => tracksData.value ?? [])
const isAdmin = useIsAdmin()
const albumVerificationState = computed(() => albumData.value ? getAlbumVerificationState(albumData.value) : "undecided")
const albumVerificationTooltip = computed(() => albumData.value ? formatAlbumVerificationTooltip(albumData.value) : "")

const { playAlbum, playShuffledAlbum, playAlbumAtIndex } = usePlayer()
useHead({ title: computed(() => albumData.value ? `${albumData.value.name} - Album` : "Album") })
</script>

<template>
	<section class="info" v-if="albumData">
		<NuxtImg
			:src="GET_FILE(albumData.file)"
			width="300"
			height="300"
			placeholder
		/>

		<div class="details">
			<div class="album-title">
				<h1>{{ albumData.name }}</h1>
				<Icon
					v-if="isAdmin && albumVerificationState !== 'approved'"
					name="lucide:badge-check"
					:class="['verification-icon', albumVerificationState]"
					:aria-label="albumVerificationTooltip"
					:title="albumVerificationTooltip"
				/>
			</div>
			<ArtistName :artists="albumData.artists" class="artist" />

			<div class="buttons">
				<Button
					icon-name="lucide:play"
					@click="() => playAlbum(tracks)"
					>Play</Button
				>
				<Button
					icon-name="lucide:shuffle"
					@click="() => playShuffledAlbum(tracks)"
					>Shuffle</Button
				>
			</div>
		</div>
	</section>

	<section class="tracks">
		<TrackRow
			v-for="(track, i) in tracks"
			:key="track._id"
			:track="track"
			:index="i"
			@play-album-at-index="() => playAlbumAtIndex(tracks, i)"
		/>
	</section>

	<Slider
		v-if="primaryArtist && moreAlbums.length"
		:title="`More by ${primaryArtist.name}`"
	>
		<AlbumCard
			v-for="album in moreAlbums"
			:key="album._id"
			:name="album.name"
			:file="GET_FILE(album.file)"
			:artists="album.artists"
			:_id="album._id"
			:verification="album.verification"
			:approved-track-count="album.approvedTrackCount"
			:partially-approved-track-count="album.partiallyApprovedTrackCount"
			:unapproved-track-count="album.unapprovedTrackCount"
			:denied-track-count="album.deniedTrackCount"
		/>
	</Slider>
</template>

<style lang="scss" scoped>
@use "@/styles/variables" as *;
@use "@/styles/util";

.info {
	display: flex;
	gap: 1rem;
	margin-bottom: 2rem;

	& img {
		border-radius: $border-radius-standard;
	}

	.details {
		padding-top: 3.5rem;

		display: flex;
		flex-direction: column;
		gap: 0.2rem;

		& h1 {
			@include util.fontSize(32px);
			font-weight: 700;
			line-height: 2.4rem;
		}

		.album-title {
			display: flex;
			align-items: center;
			gap: 0.5rem;
		}

		.verification-icon {
			flex: 0 0 auto;

			&.denied {
				color: #ff7676;
			}

			&.undecided {
				color: #f6c453;
			}

			&.partial {
				color: #60a5fa;
			}

			&.mixed {
				color: #fb923c;
			}

			&.unapproved {
				color: #ff7676;
			}
		}

		.artist {
			@include util.fontSize(18px);
		}

		.buttons {
			margin-top: auto;
			display: flex;
			gap: 1rem;
		}
	}
}

.tracks {
	display: flex;
	flex-direction: column;
	gap: 0.4rem;
	margin-bottom: 2rem;
}
</style>
