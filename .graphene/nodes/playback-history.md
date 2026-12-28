---
type: subsystem
summary: Cross-device playback handoff, listening events, user activity signals (skips, queueing, search, exposure, not-for-me), listening stats and monthly/all-time replays
entry_points:
  - server/api/user/playback-events/index.post.ts
  - server/utils/replay.ts
  - server/api/user/playback-handoff/index.put.ts
covers:
  - server/api/user/playback-handoff/
  - server/api/user/playback-events/
  - server/api/user/activity/
  - server/api/user/liked-tracks/
  - server/api/user/disliked-tracks/
  - server/api/user/replay/
  - server/api/user/listening-stats/
  - server/utils/replay.ts
  - server/utils/activity.ts
  - server/models/playback-*
  - server/models/user-activity.ts
  - server/models/listen-context.ts
  - shared/utils/activity.ts
  - app/utils/activity.ts
  - app/composables/useTrackFeedback.ts
  - app/pages/replay/
  - app/components/Replay/
  - app/utils/replay.ts
last_commit: 8247160308d89aff94ab3e91d35ce052b6632d48
---

- Handoff is disabled when import.meta.dev is true, so it can only be tested against a production build. It is saved on state changes and every 15s while playing, expires after 5 minutes, and is deleted once restored playback starts. <!-- id:b109 -->
- Listened seconds are accumulated client-side from forward steps of 2s or less (seeks ignored), keyed by a per-Howl sessionId; the server upserts with $max and requires min(30s, 30% of duration) for a new event. Replay months are UTC. <!-- id:9be8 -->
- PlaybackEvent is permanent listening history (one document per counted play), the only source for listening-stats and monthly/all-time replays, so it has no TTL. Its sessionId identifies a single Howl play, not a login Session, despite the name. <!-- id:b19f -->
- The Replay card title font size (app/components/Replay/Artwork.vue) is limited by "September," having to fit one line in the card's ~264px content width; above about 51px the longer month names wrap the comma onto its own line. <!-- id:3117 -->
- The playback handoff also stores a `station` flag (optional in PUT, so older tabs still work) so station mode continues on another device. <!-- id:79c3 -->
- components/Replay/Artwork.vue is shared with the home station card (station node) through its optional kicker/footer props and the `violet` gradient, so changes to it restyle that card too. <!-- id:9790 -->
- PlaybackEvent holds only counted plays; everything else (skips, queue actions, saves, playlist edits, search, exposure, dislikes) is in UserActivity, so replays, stats and station weighting stay unaffected. A skip is deleted if the same sessionId later counts as a play. <!-- id:b8ac -->
- The clear-my-data option in settings, earlier deferred, now exists (see user-settings); activity still has no TTL. <!-- id:50cd -->
- User decided activity data never expires automatically (no TTL); it is only removed explicitly. <!-- id:8bae -->
- postActivity (app/utils/activity.ts) returns a promise that never rejects; the station waits on it, and on the listen's own request, before choosing its next song. <!-- id:eaa8 -->
- /replay/[period] mounts track rows 10 at a time on scroll (user's choice over rendering all 100); the API still returns all 100 so Play/Shuffle queue them. Slowness was client-side: each Track/Row mounts menus and modals (~80 elements) and requests /user/tracks/contains on mount (useTrackLibrary, one per row), while the replay API itself was ~0.15s of database time. Other long TrackRow lists have the same per-row cost. <!-- id:6a29 -->
- getReplayStats returns up to 100 tracks (user's choice) but 10 artists and albums. It also backs /user/replay (card list) and /user/data, which fetch the 100 tracks without using more than the first. <!-- id:b123 -->
- "How did you find this song?" popup (components/Player/RatingPrompt.vue, POST /api/user/rating-prompt): asked once per song, only when the user has no explicit signal and at most 2 earlier plays/skips, and only after 20 counted plays since the last question. The user wants a guaranteed gap, not a random chance, and it means an opinion, not how they discovered it. <!-- id:089e -->
- The rating prompt ("How did you like X?") asks about the previous song, only once it has been heard to the end (90% listened), stays for one song, and sits inside the player article so it lines up with it. In dev it can only be seen by passing the server gate (no shortcut is committed). <!-- id:bcd3 -->
- The activity `device` type (DEVICE_TYPES: phone, desktop, tv) is guessed client-side from the user agent in app/utils/activity.ts; TV is checked before phone because some TV browsers also say "Mobi". A browser with a desktop-looking UA on a TV (e.g. a plugged-in PC or some consoles) counts as desktop. <!-- id:070f -->
- A play is completed only if at least 90% of the track was actually listened (HEARD_FULLY_SHARE), enforced on both client and server, so seeking to the end does not count. Historical completed plays were deliberately not rewritten. <!-- id:7838 -->
- The handoff carries the current listen (sessionId, seconds, source, recommendationId) and the upcoming station pick, so a resumed play stays one play. <!-- id:c2b7 -->
- server/utils/user-data.ts deleteUserData() is shared by self-service data deletion and admin user deletion: add every new per-user collection there. <!-- id:8493 -->
