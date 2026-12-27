<script setup lang="ts">
import type { Album } from "@/utils/types"
import { GET_FILE } from "@/utils/file"
import { postActivity } from "@/utils/activity"

const { data: albumsData } = await useApiFetch<Album[]>("/user/new-albums")
const albums = computed(() => albumsData.value ?? [])

onMounted(() => {
	if (!albums.value.length) return
	postActivity({ type: "exposure", surface: "home-new-albums", itemIds: albums.value.map((album) => album._id) })
})
</script>

<template>
	<Slider v-if="albums.length" title="New Albums for You">
		<AlbumCard
			v-for="album in albums"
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
