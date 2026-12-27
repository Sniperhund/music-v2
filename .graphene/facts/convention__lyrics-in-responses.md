---
category: convention
subject: lyrics-in-responses
---

User's decision: no track response carries lyrics text. Responses have lyrics {synced} or null (no text); text comes only from GET /api/tracks/:id/lyrics (client: app/utils/lyrics.ts). The Track schema's toJSON handles document responses, but lean/aggregate results must call summarizeLyrics (server/utils/track-lyrics.ts) themselves (replay, genre tracks, search). Admin edit forms must fetch the text before saving, since a PATCH without it erases the lyrics. A running dev server needs a restart after model changes.
