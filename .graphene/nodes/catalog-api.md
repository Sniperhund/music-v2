---
type: subsystem
summary: Read APIs and user library: albums, artists, genres, tracks, search, saved tracks, playlists, recently played
entry_points:
  - server/api/search.get.ts
  - server/utils/search-index.ts
  - server/api/user/tracks.get.ts
covers:
  - server/api/albums/
  - server/api/artists/
  - server/api/genres/
  - server/api/all/
  - server/api/tracks*
  - server/api/tracks/
  - server/api/search.get.ts
  - server/api/user/
  - server/utils/search-index.ts
  - server/utils/playlists.ts
last_commit: 8247160308d89aff94ab3e91d35ce052b6632d48
edges:
  - to: auth type: depends_on reason: endpoints call requireAuthenticatedUser
  - to: server-core type: depends_on reason: queries Mongoose models
---

- Search uses in-memory Fuse indexes over all tracks/albums/artists with a 60s cache. Only the verification endpoints call invalidateSearchIndexes, so other admin edits show up in search after up to 60s. <!-- id:bd8b -->
- server/api/user/settings/ sits under this node's path but belongs to the user-settings node. <!-- id:a383 -->
- server/api/user/station.get.ts sits under this node's path but belongs to the station node. <!-- id:4c32 -->
- Existing bug seen 2026-12-27: server/api/user/new-albums.get.ts passes string IDs into Album.aggregate (no Mongoose casting), so it returns [] and the home "New Albums for You" section (and its exposure record) never appears. <!-- id:67f2 -->
