---
type: subsystem
summary: Sign-in, refresh tokens, sessions, origin checks and client-side session refresh, end to end
entry_points:
  - server/utils/auth.ts
  - server/api/auth/session.get.ts
  - app/composables/useAuth.ts
covers:
  - server/api/auth/
  - server/utils/auth*
  - server/utils/refresh-tokens.ts
  - server/utils/sign-in-rate-limit.ts
  - server/models/session.ts
  - server/models/user.ts
  - app/composables/useAuth.ts
  - app/middleware/
  - app/pages/auth*
last_commit: 48358f3
edges:
  - to: server-core type: depends_on reason: sessions and users are Mongoose models
---

- Two credentials: a 30-day HttpOnly refreshToken cookie (max 10 per user, legacy single refreshToken field migrated lazily) and a short musicSession cookie. GET /api/auth/session silently mints a new session from the refresh cookie. New users have verified=false and cannot authenticate until verified. <!-- id:7cce -->
- requireAuthenticatedUser only accepts bearer tokens with allowBearer, and checks Origin only for unsafe methods with cookie auth. All admin endpoints and playback-handoff pass skipOriginCheck: true, so their CSRF protection rests on the SameSite=lax cookie alone. <!-- id:d1e8 -->
- Sign-in rate limit is an in-memory per-IP map (5 failures per 15 min): reset on restart and not shared between instances. Session TTL (NUXT_TOKEN_EXPIRE) is baked into the Mongo TTL index the first time the Session model is compiled. <!-- id:3ab1 -->
- User.settings (Mixed, default {}) is owned by the user-settings node; it is not select: false, so it also comes back on the user document from requireAuthenticatedUser and GET /api/user. <!-- id:72dd -->
- User documents also carry dislikedTracks (station "Not for me", see the station node); it has no bearing on auth. <!-- id:14c2 -->
- requireAuthenticatedUser records event.context.userRole, and defineAuthenticatedEventHandler uses it to strip admin-only review data from non-admin responses (see the verification node). <!-- id:336c -->
- POST /api/auth/signin alone does not give a usable session in a script: call GET /api/auth/session afterwards, or every request is 401, which can make access-control tests pass falsely. <!-- id:01ef -->
