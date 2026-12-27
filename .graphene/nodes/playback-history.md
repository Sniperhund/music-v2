---
type: subsystem
summary: Cross-device playback handoff, listening events, listening stats and monthly/all-time replays
entry_points:
  - server/api/user/playback-events/index.post.ts
  - server/utils/replay.ts
  - server/api/user/playback-handoff/index.put.ts
covers:
  - server/api/user/playback-handoff/
  - server/api/user/playback-events/
  - server/api/user/replay/
  - server/api/user/listening-stats/
  - server/utils/replay.ts
  - server/models/playback-*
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
