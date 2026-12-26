<script setup lang="ts">
import { GET_FILE } from "@/utils/file"
import { loadAlbumSliderData } from "@/utils/albumSliderData"

const data = ref<Awaited<ReturnType<typeof loadAlbumSliderData>>>([])

onMounted(async () => {
	data.value = await loadAlbumSliderData()
})
</script>

<template>
	<section class="slider">
		<template v-for="item in data" :key="item.genre._id">
			<Slider v-if="item.albums.length" :title="item.genre.name">
				<AlbumCard
					v-for="album in item.albums"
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
	</section>
</template>

<style lang="scss" scoped>
.slider {
	display: flex;
	flex-direction: column;
	gap: 1rem;
}
</style>
