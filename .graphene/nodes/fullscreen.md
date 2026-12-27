---
type: subsystem
summary: Fullscreen now-playing view: synced lyrics and beat-reactive album-art background (WebGPU with CPU fallback)
entry_points:
  - app/components/Player/Fullscreen.vue
  - app/components/Player/Fullscreen/Background/Wash.vue
covers:
  - app/components/Player/Fullscreen.vue
  - app/components/Player/Fullscreen/
  - app/composables/useFullscreen.ts
  - app/utils/beat.ts
  - app/utils/parseLyrics.ts
last_commit: 8247160308d89aff94ab3e91d35ce052b6632d48
edges:
  - to: player type: depends_on reason: reads beatEnergy, position and current song
---

- Fullscreen.vue .content-container: the track column is 500px both with and without lyrics (centred when without). Don't give the grid items `margin: auto`: it makes TrackDisplay shrink to its text and controls, rendering the cover small. <!-- id:f4fc -->
- Player/Fullscreen/LyricsDisplay.vue fetches the current song's lyrics only while fullscreen is open; the queued Track only says whether lyrics exist and are synced. <!-- id:f196 -->
- Hovering the player's expand icon prefetches lyrics into requestCache; LyricsDisplay reads them through loadLyrics (app/utils/lyrics.ts). Editors use fetchLyrics, which bypasses the cache so they never save over newer text. <!-- id:68b3 -->
