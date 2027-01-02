---
type: subsystem
summary: /settings (equalizer; "Your data": link to /listening and delete all data) and /listening (period-based listening summary); GET/PATCH /api/user/settings, DELETE /api/user/data, GET /api/user/listening
entry_points:
  - shared/utils/settings.ts
  - app/pages/settings.vue
  - app/composables/useUserSettings.ts
  - server/api/user/settings/index.patch.ts
covers:
  - shared/utils/settings.ts
  - shared/utils/equalizer.ts
  - app/pages/settings.vue
  - app/composables/useUserSettings.ts
  - server/api/user/settings/
  - server/api/user/data/
  - app/components/Settings/
  - app/utils/equalizer.ts
  - app/utils/equalizerFile.ts
  - app/ui/VerticalSlider.vue
  - app/pages/listening.vue
  - app/components/Listening/
  - server/api/user/listening/
  - server/utils/listening.ts
  - shared/utils/listening.ts
last_commit: bd64b5f
edges:
  - to: auth type: depends_on reason: settings are a field on the User model, endpoints require auth
---

- The Equalizer (components/Settings/Equalizer.vue, ui/VerticalSlider.vue) is the first setting; the user approved its forced sizes (12rem slider height, 6px track, 14px handle). updateSettings is optimistic and debounced 400ms with module-level pending state. The player plugin consumes the same data, refetching on play because its pre-sign-in request fails. <!-- id:fe4f -->
- The admin "Lyrics review after track" toggle stays in ui/Sidebar.vue (localStorage), not in settings. Server code cannot import from app/ via #app/ (it resolves to Nuxt internals), so shared definitions live in shared/utils/ (#shared/). <!-- id:2b4e -->
- The EQ has two modes with separate stored curves: simple (equalizerGains, 10 sliders) and advanced (equalizerBands parametric + equalizerPresets). Definitions and validators are in shared/utils/equalizer.ts; activeEqBands picks what plays. User approved advanced-mode forced sizes: graph 16rem tall, 14px points, band inputs 100% of their grid column. Preamp is always automatic (imported Preamp lines are ignored). <!-- id:73f6 -->
- DELETE /api/user/data clears everything about the user except the account and sign-ins. Any new per-user collection or User field must be added there (and to the modal text in components/Settings/YourData.vue). <!-- id:5554 -->
- The delete-data confirm button is ui/Button with only its colour overridden. <!-- id:9dfc -->
- The settings "Your data" panel shows no figures: a short statement of what is stored, a button to /listening and Delete. The user preferred that to a list of counts, so GET /api/user/data was removed (DELETE remains). <!-- id:425e -->
- /listening was built from the proposal at https://claude.ai/artifact/1MJAFPe7mjKR6nqUkxHSmj. User chose its own page (not inside settings) and approved these forced sizes only: 8rem chart, 0.5rem share bars with percentage segments, 40x40px artist pictures. Listening time is a line graph (user asked to replace the bars). The calculation is a pure function (server/utils/listening.ts) over all the user's plays. It refreshes on tab return and on the player's countedPlays ref. <!-- id:c0fa -->
- The listening page body is components/Listening/Dashboard.vue (a userId prop means an admin viewing someone else); pages/listening.vue only mounts it. The query handling and database reads are in server/utils/listening-summary.ts. <!-- id:25b3 -->
- The listening chart now lives in app/ui/LineChart.vue, shared with /admin; Dashboard.vue maps the timeline to {key, value} for it, so changes to the chart affect both pages. <!-- id:c81d -->
- Components/Listening/Dashboard.vue labels play sources and device types with Records keyed by the shared types, so a new SOURCE_TYPES or DEVICE_TYPES value (shared/utils/activity.ts) also needs a label there. <!-- id:8d8d -->
- The /listening "sound" panel comes from server/utils/audio/facts.ts (see the audio-intelligence node). It is null, and the panel hidden, when fewer than 5 played songs are analysed or the audio index fails. <!-- id:3238 -->
