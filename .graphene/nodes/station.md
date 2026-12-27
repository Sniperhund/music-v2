---
type: subsystem
summary: Personal radio: home 'Top Picks for You' card, endless station picked from listening history and saved tracks
entry_points:
  - server/utils/station.ts
  - app/components/Station/Picks.vue
  - app/plugins/player.ts
covers:
  - server/utils/station.ts
  - server/api/user/station.get.ts
  - app/components/Station/
last_commit: 7946430
edges:
  - to: player type: depends_on reason: playStation, refill and station-mode flag live in the player plugin
  - to: playback-history type: depends_on reason: taste comes from PlaybackEvent; handoff stores the station flag
---

- Station mode is ended by player clear() (so every playAlbum* path) and by syncPartySnapshot. Code that replaces the queue but should stay in the station must pass playAlbumAtIndex(..., { keepStation: true }), as Queue.vue does. <!-- id:8b16 -->
- To run server utils against the local DB outside Nitro: esbuild --bundle --platform=node --format=esm --packages=external --alias:'#server'=$PWD/server with the outfile inside the repo, then node --env-file=.env (bun fails on the mongodb driver). <!-- id:4a59 -->
- The user wants the station card to match the Replay cards, so Station/Picks.vue renders components/Replay/Artwork.vue (kicker/footer props, `violet` gradient). They rejected a dark panel with rings, badge and play button as worse and 'too much like Claude'. <!-- id:740c -->
- User.dislikedTracks ("Not for me" in the TrackRow and player bar ellipsis menus) is removed from station candidates after taste weighting, so it does not change artist/genre weights. <!-- id:7e4b -->
