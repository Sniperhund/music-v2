---
type: subsystem
summary: Admin CRUD for artists, albums, tracks, genres and users, including audio transcoding and S3 upload/delete
entry_points:
  - server/api/admin/track.post.ts
  - server/utils/audio-files.ts
  - server/utils/object-storage.ts
covers:
  - server/api/admin/
  - server/utils/admin-form.ts
  - server/utils/upload-files.ts
  - server/utils/audio-files.ts
  - server/utils/object-storage.ts
  - app/pages/admin*
  - app/components/Admin/
  - app/composables/useAdminDelete.ts
  - app/layouts/admin.vue
last_commit: 2ee9ebf
edges:
  - to: auth type: depends_on reason: admin-only auth with bearer allowed
  - to: server-core type: depends_on reason: writes catalog models; S3 runtime config
---

- Force-deleting an artist deletes every track and album listing that artist, including collaborations. Tracks on those deleted albums that do not list the artist are left orphaned (artist.delete.ts). Without force the delete returns 409 with dependents, which useAdminDelete turns into a confirm dialog. <!-- id:1fb7 -->
- The /admin dashboard shows track, album and artist totals from GET /api/admin/stats (countDocuments). Being a useApiFetch GET, the totals can be up to 30s stale after admin mutations unless clearRequestCache() is called. <!-- id:eff9 -->
- /all/tracks and other track lists omit lyrics text, so Track/EditModal.vue and pages/admin/songs.vue fetch it before opening the form. <!-- id:f1b4 -->
- Track upload writes S3 keys tracks/<uuid>/{original.ext,mid.m4a,high.m4a}; Track.fileDir is the prefix and the client only plays high.m4a. Needs ffmpeg/ffprobe on PATH. Media lives in S3, not local disk. Older tracks may still hold low.mp3, mid.mp3 and low.m4a until scripts/remove_extra_renditions.py --delete is run; some older folders have no original, and the script skips those. <!-- id:ecde -->
- Admin endpoints that delete, edit or re-verify tracks or albums also call invalidateStationCatalogue() (see the station node). <!-- id:fa7b -->
- Admins see a user's listening at /admin/users/[id] (GET /api/admin/user/listening?id=). It renders the same components/Listening/Dashboard.vue as /listening, and both endpoints use server/utils/listening-summary.ts, so change them together. The users list is pages/admin/users/index.vue. <!-- id:dbe9 -->
- The /admin totals each have a line graph of the running total from GET /api/admin/stats `growth` (server/utils/library-growth.ts), dated by ObjectId creation time since tracks and artists have no timestamps; deleted items drop out of the history. User approved a 4rem chart height there and wanted just the total as a line graph. <!-- id:0248 -->
- The "Evaluation" sidebar section and app/pages/admin/listening-test/ are a temporary tool (see the listening-test node): remove both together once an audio model is chosen. <!-- id:3c91 -->
