---
type: subsystem
summary: Nitro foundation: Mongo connection, runtime config, Mongoose models, request validation and API docs
entry_points:
  - server/utils/backend-config.ts
  - server/utils/api-validation.ts
  - nuxt.config.ts
covers:
  - server/models/
  - server/plugins/
  - server/utils/database.ts
  - server/utils/backend-config.ts
  - server/utils/api-validation.ts
  - server/utils/openapi.ts
  - server/routes/
  - nuxt.config.ts
  - .env.example
last_commit: 8247160308d89aff94ab3e91d35ce052b6632d48
---

- Config is read at runtime through getBackendRuntimeConfig: NUXT_* first, then legacy names (MONGODB_URI, TOKEN_EXPIRE, S3_*). Media URLs are NUXT_PUBLIC_MEDIA_BASE_URL plus the S3 key. <!-- id:ca13 -->
- server/utils/openapi.ts is a hand-maintained operation list (served at /schema, Swagger UI at /docs), so new or changed endpoints need a manual entry there. <!-- id:3926 -->
- In server/utils/openapi.ts, a body: "json" operation gets a fallback {name} request schema unless its path is special-cased in operationSpec's bodySchema chain. <!-- id:b6bd -->
- PlaybackHandoff has a `station` boolean (default false) for station mode, and openapi.ts lists GET /user/station with a repeated `exclude` query field. <!-- id:6222 -->
- Listening context fields shared by PlaybackEvent and UserActivity are defined once in models/listen-context.ts, with their allowed values in shared/utils/activity.ts. <!-- id:05ad -->
- openapi.ts lists GET/DELETE /user/data. <!-- id:e6be -->
- The Track schema has a toJSON transform that replaces lyrics text with {synced} or null; document.lyrics on the server still holds the text. <!-- id:cd19 -->
- User.likedTracks and User.dislikedTracks are kept mutually exclusive by their PUT endpoints, not by the schema. <!-- id:cc86 -->
- openapi.ts lists POST /user/rating-prompt. <!-- id:6c29 -->
- UserActivity is indexed by (userId, type, at) and (userId, trackId) for the station and rating-prompt lookups; it never expires, so new query shapes on it need an index. <!-- id:da5f -->
- The operations list in server/utils/openapi.ts is hand-maintained: adding or removing an API route means editing it too. <!-- id:6466 -->
- openapi.ts entries take `admin: true` or `auth: true` and list query parameter names in `query`; GET /admin/user/listening lists only `id`, not its range and offset. <!-- id:7714 -->
