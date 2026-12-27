import { cfetch } from "@/utils/cfetch"
import { cachedRequest, prefetchRequest } from "@/utils/requestCache"
import type { Lyrics } from "@/utils/types"

const lyricsPath = (trackId: string) => `/tracks/${trackId}/lyrics`

/** Always asks the server, so editors never save over newer text. */
export const fetchLyrics = async (trackId: string) =>
	(await cfetch<Lyrics | undefined>(lyricsPath(trackId))) || null

export const prefetchLyrics = (trackId: string) => prefetchRequest(lyricsPath(trackId))

/** For display: uses a prefetched response when there is one. */
export const loadLyrics = async (trackId: string) => {
	try {
		return (await cachedRequest<Lyrics | undefined>(lyricsPath(trackId), { baseURL: "/api" })) || null
	} catch {
		// The cached fetcher does not refresh an expired session; cfetch does.
		return fetchLyrics(trackId)
	}
}
