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

/** The words alone: synced lyrics lose their LRC timestamps and metadata lines such as [ar:...]. */
export const plainLyrics = ({ text, synced }: Lyrics) => {
	if (!synced) return text.trim()

	return text
		.split("\n")
		.filter((line) => !/^\s*\[[a-z#]+:.*\]\s*$/i.test(line))
		.map((line) => line.replace(/[[<]\d+:\d{2}(?:[.:]\d+)?[\]>]/g, "").trim())
		.join("\n")
		.trim()
}
