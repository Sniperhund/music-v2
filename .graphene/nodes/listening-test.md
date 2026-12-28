---
type: subsystem
summary: Temporary admin-only blind listening test for choosing an audio embedding model (to be removed once chosen)
entry_points:
  - server/utils/listening-test-results.ts
  - app/pages/admin/listening-test/index.vue
covers:
  - server/api/admin/listening-test/
  - server/utils/listening-test*.ts
  - server/models/listening-rating.ts
  - app/pages/admin/listening-test/
  - shared/utils/listening-test.ts
  - server/assets/listening-test.json
last_commit: 0978c68
---

- The test is a generated file, server/assets/listening-test.json (model sources per candidate). The rating API never sends model info, and results stay hidden until every pair is rated or skipped. Playback uses plain <audio> elements so it records no listening. Production audio analysis and station integration wait until the user has rated it and chosen a model. <!-- id:60a4 -->
- Benchmark scripts and embeddings are in ~/.cache/music-v2-bench/work/ (safe to delete once a model is chosen). The Python venv, audio and weights were deleted to free disk; recreate with uv: torch torchaudio "transformers<5" muq nnAudio onnx onnxruntime librosa soundfile. Keep HF_HOME on tmpfs for MuQ-MuLan (4.9GB). Proxy results 2026-12-28 (same-artist @5): MAEST 0.54, CLAP music_and_speech 0.43, EffNet 0.40, MERT95 0.39, MuQ 0.37, MuLan 0.27; none predicts listening history above chance. <!-- id:c9d0 -->
- User preference (2026-12-28): the test must be untiring to take, so it is 48 first songs with 3 candidates each, no candidate repeated among the new songs. The six models and the station take turns supplying them (Fano-plane rotation, ~20 each); built by ~/.cache/music-v2-bench/work/bench/short.py. Keep the test id when regenerating so given ratings carry over. <!-- id:ca27 -->
- User decision: results open early, once every model and the station has 7 recommendation-rated candidates (about 16 songs), with 95% ranges, because rating takes too long; rating stays possible afterwards. The user wants family members to take it too; ratings and results are currently per user and the page is admin-only. First results (2026-12-29, 48 candidates), recommendation average: MuQ-MuLan 3.00, CLAP 2.75, MAEST 2.63, EffNet 2.50, MERT 2.33, station 2.29, MuQ 2.22; the top three are a tie. No model chosen yet. <!-- id:2193 -->
