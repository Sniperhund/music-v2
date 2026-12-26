import type { Album, Genre } from "@/utils/types"
import { cfetch } from "@/utils/cfetch"

type GenreAlbums = { genre: Genre; albums: Album[] }

const cacheKey = "album-slider-data"
let pending: Promise<GenreAlbums[]> | null = null

const fetchAlbumSliderData = async () => {
	const genres = await cfetch<Genre[]>("/genres/random")
	const results = await Promise.allSettled(
		(genres ?? []).map(async (genre) => ({
			genre,
			albums: await cfetch<Album[]>(`/genres/albums/${genre._id}`),
		})),
	)

	const data = results
		.filter((result): result is PromiseFulfilledResult<GenreAlbums> => result.status === "fulfilled")
		.map((result) => result.value)

	sessionStorage.setItem(cacheKey, JSON.stringify(data))
	return data
}

// Client only. Preloading and rendering share the same in-flight request.
export const loadAlbumSliderData = async (): Promise<GenreAlbums[]> => {
	const cached = sessionStorage.getItem(cacheKey)
	if (cached) {
		try {
			return JSON.parse(cached)
		} catch {
			sessionStorage.removeItem(cacheKey)
		}
	}

	pending ??= fetchAlbumSliderData().finally(() => {
		pending = null
	})
	return pending
}

export const preloadAlbumSliderData = () => {
	loadAlbumSliderData().catch(() => undefined)
}
