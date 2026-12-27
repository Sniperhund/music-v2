/**
 * What track responses carry in place of the lyrics text, which is only served
 * by GET /api/tracks/:id/lyrics. Null means there is no text.
 */
export const summarizeLyrics = (lyrics: { synced?: boolean; text?: string | null } | null | undefined) =>
	lyrics?.text?.trim() ? { synced: Boolean(lyrics.synced) } : null
