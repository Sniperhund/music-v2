---
type: subsystem
summary: Howler-based playback engine (queue, repeat, media session, beat analysis) and its player/queue UI
entry_points:
  - app/plugins/player.ts
  - app/components/Player/index.vue
covers:
  - app/plugins/player.ts
  - app/composables/usePlayer*
  - app/composables/useSong.ts
  - app/components/Player/index.vue
  - app/components/Player/Queue.vue
  - app/utils/file.ts
last_commit: 8247160308d89aff94ab3e91d35ce052b6632d48
edges:
  - to: playback-history type: depends_on reason: posts listening events and saves/restores handoff
---

- The plugin monkeypatches Howler._obtainHtml5Audio to set crossOrigin=anonymous so captureStream beat analysis and artwork reads work with S3 media; the bucket therefore needs CORS. Beat analysis runs only in fullscreen while playing. <!-- id:e0ff -->
- queue holds only the upcoming tracks, currentQueue the full list used to refill on repeat, prevQueue the history (newest first). playAlbumAtIndex advances with next(false) up to the index. <!-- id:4821 -->
- Equalizer (utils/equalizer.ts) routes the Howler html5 element through Web Audio with createMediaElementSource, which is permanent per element and can only be called once (hence the WeakSet). Elements are only routed once a user enables the EQ and the AudioContext is running, since a suspended context would make them silent; disabling just flattens the filters. Needs crossOrigin/CORS on media. <!-- id:4bd4 -->
- The EQ chain has one BiquadFilter per enabled band and none when disabled (low/high pass and notch have no neutral gain). Web Audio takes Q in dB for lowpass/highpass and ignores it for shelves; stored Q is linear. <!-- id:a64f -->
- Howls held in Vue refs come back as proxies: player.ts keeps the raw Howl in its Listen state and compares with toRaw(sound.value). Comparing directly silently records no plays, and typecheck does not catch it. <!-- id:190d -->
- Play source is kept per track object in a WeakMap (from the current route when queued), and intent in pendingIntent, read when the Howl is created. Internal queueing must use enqueue(): addToQueue records a user queue action. <!-- id:eff5 -->
- discardPlayback() stops playback without reporting the listen, used before deleting user data so the player does not write it back. <!-- id:dd3d -->
- Station mode keeps exactly one station-chosen upcoming song (stationPick; user-queued songs stay alongside). updateStationPick waits for the last listen to be saved (`reported`) before fetching; call refreshStation() after any action that changes taste data. prevQueue and currentQueue are capped at 100; stationGeneration drops late responses. <!-- id:0a84 -->
- Queued tracks have no lyrics text, only lyrics {synced} or null. <!-- id:9c36 -->
- The expand icon in Player/index.vue prefetches the current song's lyrics on pointerenter (see the fullscreen node). <!-- id:8684 -->
- PlayerRatingPrompt is rendered inside the player article; index.vue offsets it when the player is inactive (slid off screen). <!-- id:2a04 -->
- usePlayer().countedPlays goes up the first time each listen is saved as a counted play; the /listening page watches it to refresh. <!-- id:91df -->
- Listen time is measured by shared/utils/coverage.ts from media element timeupdate/seeking/seeked (works in hidden tabs): listenedSeconds counts repeats, coveredSeconds is unique, completion needs 90% covered. Plays before 2026-12-29 have no coveredSeconds and are left as they were. <!-- id:9b05 -->
- The player ellipsis menu has "Copy lyrics" (only when the song has lyrics). It copies plainLyrics() from app/utils/lyrics.ts, which strips LRC timestamps and metadata lines from synced lyrics. Hovering the menu prefetches the lyrics so the clipboard write happens close to the click. <!-- id:7b30 -->
