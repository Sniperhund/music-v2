---
category: gotcha
subject: typecheck-baseline
---

As of 2026-12-27, `bun run typecheck` passes (exit 0) but still prints a vue-router/volar/sfc-route-blocks plugin resolve warning (ERR_PACKAGE_PATH_NOT_EXPORTED) and a duplicated REFRESH_TOKEN_TTL_MS import warning.
