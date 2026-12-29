---
type: subsystem
summary: Personal radio: home 'Top Picks for You' card, endless station scored from listening history, skips, choices and feedback
entry_points:
  - server/utils/station.ts
  - server/utils/station-score.ts
  - app/components/Station/Picks.vue
  - app/plugins/player.ts
covers:
  - server/utils/station.ts
  - server/utils/station-score.ts
  - server/utils/station-catalogue.ts
  - server/api/user/station.get.ts
  - app/components/Station/
last_commit: 7946430
edges:
  - to: player type: depends_on reason: playStation, refill and station-mode flag live in the player plugin
  - to: playback-history type: depends_on reason: taste comes from PlaybackEvent; handoff stores the station flag
  - to: audio-intelligence type: depends_on reason: untried and fallback weights are multiplied by the audio factor
---

- Station mode is ended by player clear() (so every playAlbum* path) and by syncPartySnapshot. Code that replaces the queue but should stay in the station must pass playAlbumAtIndex(..., { keepStation: true }), as Queue.vue does. <!-- id:8b16 -->
- To run server utils against the local DB outside Nitro: esbuild --bundle --platform=node --format=esm --packages=external --alias:'#server'=$PWD/server with the outfile inside the repo, then node --env-file=.env (bun fails on the mongodb driver). <!-- id:4a59 -->
- The user wants the station card to match the Replay cards, so Station/Picks.vue renders components/Replay/Artwork.vue (kicker/footer props, `violet` gradient). They rejected a dark panel with rings, badge and play button as worse and 'too much like Claude'. <!-- id:740c -->
- All taste weights live in server/utils/station-score.ts (pure functions); station.ts loads the data and fills the batch (saved, untried, familiar, genre shares). Disliked songs are removed from candidates after scoring so they can still count against their artists. <!-- id:63dd -->
- Time-of-day, device and shuffle/repeat scoring (step 4 of the station plan) is deliberately not built: the user's plan waits for a few weeks of collected data. <!-- id:9749 -->
- No test framework: compare old and new picks by bundling both station.ts versions with esbuild (--alias #server and #shared) and sampling many batches against a throwaway mongod. <!-- id:23bf -->
- The user wants the station to show only its next song and re-pick from new data, so it feels live. GET /user/station returns one track, so batch shares are drawn per slot by chance (rounding shares of 1 would always give familiar). <!-- id:a3a7 -->
- "Like" and "Not for me" (useTrackFeedback, in the TrackRow and player bar ellipsis menus) are mutually exclusive, enforced by the PUT endpoints. A like is separate from Save to Library: it weighs more than a save in scoring and shares the saved slot, without adding to the library. <!-- id:7708 -->
- A "It's okay" answer to the rating prompt (rating-okay activity) scores as a mild positive. <!-- id:5fa5 -->
- utils/station-catalogue.ts caches playable tracks for 60s; any endpoint that deletes, moves or re-verifies tracks or albums must call invalidateStationCatalogue(). The cached maps are shared, so station.ts copies before removing disliked songs. <!-- id:e177 -->
- Benchmark 2026-12-27 (20k tracks, 36k plays, 22k activities): a pick took about 340ms before the catalogue cache and 200ms after; rating-prompt activity lookups went from 86ms to 1ms with the new indexes. The rest of the pick time has not been profiled. <!-- id:e48a -->
- Station picks are Recommendation documents (server/models/recommendation.ts) with a lifecycle: selected (station.get), queued/started/discarded (POST /user/recommendations/{id}), listened/skipped/rejected. Only started picks count as ignored offers; GET /user/station no longer records an exposure activity, and old exposure rows age out after 14 days. <!-- id:10ba -->
- pickStationTracks returns {id, context}; context is stored on Recommendation.context. Audio (mode off/compare/on, default compare) only touches untried, fallback and fill weights, about a quarter of picks. <!-- id:9d42 -->
