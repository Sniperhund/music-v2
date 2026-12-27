import { cfetch } from "@/utils/cfetch"
import type { Lyrics } from "@/utils/types"

const lyricsPath = (trackId: string) => `/tracks/${trackId}/lyrics`

export const fetchLyrics = async (trackId: string) =>
	(await cfetch<Lyrics | undefined>(lyricsPath(trackId))) || null
