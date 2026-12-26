---
category: gotcha
subject: typecheck-baseline
---

As of 2026-12-26, `bun run typecheck` exits 1 because of TS2345 in server/utils/sign-in-rate-limit.ts(20,34); it also prints a vue-router/volar/sfc-route-blocks plugin resolve warning.
