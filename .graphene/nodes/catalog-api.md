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
- Album.aggregate does not cast IDs, so server/api/user/new-albums.get.ts must convert them to ObjectIds in $match; passing strings silently returns []. <!-- id:8546 -->
- server/api/user/data/ sits under this node's path but belongs to the user-settings node. <!-- id:11ce -->
- The track search index (server/utils/search-index.ts) already matches on lyrics.text as well as name, so lyric search exists at the query level; no match positions are requested (includeMatches is unset). <!-- id:b57f -->
- Track responses carry lyrics {synced} or null, never the text (see project fact convention/lyrics-in-responses); search still indexes the text and strips it from results. <!-- id:6b57 -->
- server/api/user/liked-tracks/ and disliked-tracks/ sit under this node's path but belong to the playback-history and station nodes. <!-- id:8896 -->
- server/api/user/rating-prompt/ sits under this node's path but belongs to the playback-history node. <!-- id:c538 -->
- GET /api/user/data no longer exists; listening figures come from GET /api/user/listening. GET /api/user/listening-stats has no caller in app/. <!-- id:0775 -->
- GET /api/user/listening is a thin wrapper over server/utils/listening-summary.ts, which the admin endpoint shares; the caller passes the user ID and decides who may see it. <!-- id:1da3 -->
