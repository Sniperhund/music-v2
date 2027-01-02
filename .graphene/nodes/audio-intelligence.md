---
type: subsystem
summary: CLAP analysis of tracks in a separate worker process, and audio similarity in Your Station; full design in docs/audio-intelligence.md
entry_points:
  - docs/audio-intelligence.md
  - server/audio-worker/index.ts
  - server/utils/audio/scoring.ts
  - server/utils/audio/queue.ts
covers:
  - server/audio/**
  - server/audio-worker/**
  - server/utils/audio/**
  - server/api/admin/audio/**
  - app/pages/admin/audio/**
  - server/models/audio-*.ts
  - server/plugins/audio-worker.ts
  - scripts/build-audio-worker.ts
  - shared/utils/audio.ts
  - docs/audio-intelligence.md
  - tests/**
last_commit: 3b1f5fc
---

- Gotcha: index.similarity(a, b) caches the row of b, so always pass (candidate, favourite). The other order computes a row per candidate and was 65x slower at 10k tracks. <!-- id:6caf -->
- The worker is bundled separately with esbuild (nitro compiled hook; nuxt ready hook in dev), so worker edits need a dev restart, and any new worker-only dependency must be added to nitro.externals.traceInclude in nuxt.config.ts or the built server cannot load it. Verify with a copy of .output outside the repo. <!-- id:dd5b -->
- Tests: `bun run test` (tests/run.mjs, temporary mongod); set TEST_AUDIO_MODEL_DIR to include the real-worker tests. tests/fixtures/station-v1.ts is the frozen pre-audio station used to prove off mode is unchanged. <!-- id:221b -->
- User decision 2026-12-29: CLAP (music and speech) is the sole model; no further model evaluation, combined scoring or other audio features. Node vectors matched the listening-test PyTorch vectors on all 508 tracks. Not yet run on the production server. <!-- id:d804 -->
- The /listening page shows "How your music sounds" facts from server/utils/audio/facts.ts (via getListeningSummary, independent of station mode). The user asked for fun facts from the AI; they are similarity-only on purpose, since mood/genre labels were ruled out of scope. <!-- id:2a03 -->
