---
type: subsystem
summary: Per-user settings synced across clients: /settings page, GET/PATCH /api/user/settings, User.settings, useUserSettings
entry_points:
  - shared/utils/settings.ts
  - app/pages/settings.vue
  - app/composables/useUserSettings.ts
  - server/api/user/settings/index.patch.ts
covers:
  - shared/utils/settings.ts
  - app/pages/settings.vue
  - app/composables/useUserSettings.ts
  - server/api/user/settings/
last_commit: bd64b5f
edges:
  - to: auth type: depends_on reason: settings are a field on the User model, endpoints require auth
---

- As created (2026-12-26) there are no settings and the page is only a heading, as requested. The admin "Lyrics review after track" toggle in ui/Sidebar.vue was not moved into it. Server code cannot import from app/ via #app/ (it resolves to Nuxt internals), so shared definitions live in shared/utils/ (#shared/). <!-- id:f23d -->
