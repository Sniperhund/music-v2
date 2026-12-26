---
type: subsystem
summary: Per-user settings synced across clients (currently the equalizer): /settings page, GET/PATCH /api/user/settings, User.settings, useUserSettings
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
  - app/components/Settings/
  - app/utils/equalizer.ts
  - app/ui/VerticalSlider.vue
last_commit: bd64b5f
edges:
  - to: auth type: depends_on reason: settings are a field on the User model, endpoints require auth
---

- The Equalizer (components/Settings/Equalizer.vue, ui/VerticalSlider.vue) is the first setting; the user approved its forced sizes (12rem slider height, 6px track, 14px handle). updateSettings is optimistic and debounced 400ms with module-level pending state. The player plugin consumes the same data, refetching on play because its pre-sign-in request fails. <!-- id:fe4f -->
- The admin "Lyrics review after track" toggle stays in ui/Sidebar.vue (localStorage), not in settings. Server code cannot import from app/ via #app/ (it resolves to Nuxt internals), so shared definitions live in shared/utils/ (#shared/). <!-- id:2b4e -->
