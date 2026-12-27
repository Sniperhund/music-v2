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
last_commit: d1b8ea8
edges:
  - to: auth type: depends_on reason: admin-only auth with bearer allowed
  - to: server-core type: depends_on reason: writes catalog models; S3 runtime config
---

- Track upload writes S3 keys tracks/<uuid>/{original.ext,low.mp3,mid.mp3,low.m4a,mid.m4a,high.m4a}; Track.fileDir is the prefix and the client only plays high.m4a. Needs ffmpeg/ffprobe on PATH. Media lives in S3, not local disk. <!-- id:9bba -->
- Force-deleting an artist deletes every track and album listing that artist, including collaborations. Tracks on those deleted albums that do not list the artist are left orphaned (artist.delete.ts). Without force the delete returns 409 with dependents, which useAdminDelete turns into a confirm dialog. <!-- id:1fb7 -->
- The /admin dashboard shows track, album and artist totals from GET /api/admin/stats (countDocuments). Being a useApiFetch GET, the totals can be up to 30s stale after admin mutations unless clearRequestCache() is called. <!-- id:eff9 -->
- /all/tracks and other track lists omit lyrics text, so Track/EditModal.vue and pages/admin/songs.vue fetch it before opening the form. <!-- id:f1b4 -->
