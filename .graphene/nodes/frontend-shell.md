---
type: subsystem
summary: Pages, layouts, shared UI primitives, styles and the client data-fetching/caching layer
entry_points:
  - app/composables/useApiFetch.ts
  - app/layouts/default.vue
  - app/app.vue
covers:
  - app/ui/
  - app/layouts/
  - app/styles/
  - app/pages/
  - app/utils/cfetch.ts
  - app/utils/requestCache.ts
  - app/utils/types.ts
  - app/composables/useApiFetch.ts
  - app/app.vue
last_commit: 8247160308d89aff94ab3e91d35ce052b6632d48
edges:
  - to: auth type: depends_on reason: fetch helpers refresh the session on 401
---

- Client GETs through useApiFetch are cached 30s in utils/requestCache; after mutations call clearRequestCache() (and refreshNuxtData) or stale data is shown. useApiFetch and cfetch both refresh the session once on 401; plain $fetch does not. <!-- id:f5f1 -->
- Visual theme (user wants new UI to fit it): monochrome dark, transparent panels with 1px $color-border and $border-radius-standard, $color-button-hover on hover, $color-accent red used sparingly. app/pages/admin/index.vue tiles follow this. <!-- id:2840 -->
