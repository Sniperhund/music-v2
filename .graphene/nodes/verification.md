---
type: subsystem
summary: Admin review of song, lyrics and album quality: statuses, queues and in-player review
entry_points:
  - server/api/admin/verification.patch.ts
  - server/utils/verified-tracks.ts
  - server/utils/verification-visibility.ts
  - app/composables/useTrackVerification.ts
covers:
  - server/api/admin/verification*
  - server/api/admin/tracks/
  - server/utils/verified-tracks.ts
  - server/utils/verification-track-page.ts
  - server/utils/verification-visibility.ts
  - server/utils/album-track-verification.ts
  - app/composables/useTrackVerification.ts
  - app/composables/useAdminVerificationPage.ts
  - app/composables/useIsAdmin.ts
  - app/components/Track/*Verification*
  - app/utils/albumVerification.ts
last_commit: ea541d8
edges:
  - to: admin-content type: extends reason: admin review on top of catalog records
  - to: catalog-api type: depends_on reason: invalidates the search index after decisions
  - to: player type: depends_on reason: player pauses at track end for lyrics review
---

- Track has verification.song and verification.lyrics (also approved-with-changes and instrumental); Album has its own verification. Only synced lyrics can be approved. Editing lyrics resets lyrics status; editing a denied song resets it to undecided. <!-- id:0c51 -->
- Queue filters live in buildVerificationQuery (server/utils/verified-tracks.ts), shared by the paginated queue endpoints and countVerificationTracks, which GET /api/admin/stats uses for the dashboard counts. <!-- id:e7e9 -->
- The player bar ellipsis menu is shown to everyone (for "Not for me"); only its verification items are admin-only. <!-- id:d564 -->
- The client tells whether a track has lyrics from lyrics being non-null; the server returns null for blank text. <!-- id:5efc -->
- User's decision: only admins see verification data. defineAuthenticatedEventHandler strips `verification` and the album *TrackCount keys from responses when requireAuthenticatedUser recorded a non-admin role (server/utils/verification-visibility.ts, matched by key name, so a new review field needs adding there). The party socket bypasses that wrapper and strips per peer. Client badges must be gated with useIsAdmin(), since missing data otherwise reads as "not approved". <!-- id:47e6 -->
- Verification decisions clear both the search index and the station catalogue cache. <!-- id:9544 -->
