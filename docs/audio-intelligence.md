# Audio intelligence

How Music v2 analyses the sound of its tracks and uses it in Your Station. It describes the code as built, for review by someone who was not there while it was written.

Where something was not verified, or differs from the original proposal, it says so. The [independent review notes](#independent-review-notes) collect those points.

## Contents

- [Background and decisions](#background-and-decisions)
- [The model](#the-model)
- [Analysis pipeline](#analysis-pipeline)
- [Recommendation algorithm](#recommendation-algorithm)
- [Behavioural tracking](#behavioural-tracking)
- [Administration and operations](#administration-and-operations)
- [Performance and verification](#performance-and-verification)
- [Independent review notes](#independent-review-notes)

## Background and decisions

### Goals and scope

- Describe what every track sounds like, locally, without external AI services.
- Recommend by sound as well as by artist, genre and behaviour.
- Improve Your Station by extending its scoring, not replacing it.
- Record enough about each pick to judge later whether this helps.

Left out on purpose: BPM, key, mood and other labels, more than one model, stored user profiles, taste clusters, a vector database, automatic playlists, playback features such as AutoMix, and Home page recommendations (only the station changed).

### Model benchmarks

508 tracks, on a Ryzen 9 3900X. "Same artist" and "same album" are how often the five nearest tracks share one (the artist on another album). They are rough proxies: they say a model notices something consistent, not that it recommends well. CPU times for the PyTorch models come from only three tracks.

| Model | Same artist | Same album | CPU per track | Peak memory | Vector | Licence |
| --- | --- | --- | --- | --- | --- | --- |
| MAEST (layer 6) | .54 | .50 | 5.6 s (10 threads) | 1.0 GB | 9 KB | non-commercial |
| **CLAP music and speech** | .43 | .45 | 4.4 s | 1.3 GB | 2 KB | Apache-2.0 |
| Discogs-EffNet | .40 | .39 | 1.0 s | 1.3 GB | 5 KB | non-commercial |
| MERT 95M | .39 | .40 | 14 s | 1.4 GB | 3 KB | non-commercial |
| MuQ | .37 | .35 | 24 s | 3.4 GB | 4 KB | non-commercial |
| MuQ-MuLan | .27 | .23 | 23 s | 5.9 GB | 2 KB | non-commercial |

CLAP's "music only" checkpoint scored far worse (.15), and MERT 330M was no better than 95M. Analysing all of a track beat analysing part of it (CLAP, same artist: first 10 s .17, three windows .41, all windows .43). No model predicted the listening history better than chance.

### Blind listening test

One listener rated 48 of 144 candidates on 2026-12-29, 1 to 5, without seeing which model chose them.

| Model | Recommendation (95% range) | Similarity |
| --- | --- | --- |
| MuQ-MuLan | 3.00 (2.25 to 3.63) | 3.13 |
| **CLAP** | 2.75 (2.00 to 3.50) | 3.13 |
| MAEST | 2.63 (2.25 to 2.88) | 3.00 |
| Discogs-EffNet | 2.50 (1.88 to 3.13) | 2.38 |
| MERT | 2.33 (1.78 to 3.00) | 2.33 |
| Station as it was | 2.29 (1.57 to 3.00) | 2.57 |
| MuQ | 2.22 (1.67 to 2.89) | 2.67 |

Limitations, which are large:

- One rater, who had added every song to the catalogue.
- 7 to 9 candidates per model. The ranges overlap; the first three are not distinguishable.
- Each model supplied only its single closest track by another artist.
- The station was at a disadvantage: it was run for a listener who liked only the first song, and it never follows a song with the same artist.
- CLAP against the station: +0.46, range -0.70 to +1.67. It does not show that CLAP is better.

The test is still in the admin panel (Admin → Listening Test), with its ratings.

### Why CLAP, and why one model

CLAP was tied for best on the listening test, and is the only candidate that is Apache-2.0 licensed with an existing ONNX export that runs in Node. MuQ-MuLan scored slightly higher but is non-commercial, has only unofficial ONNX exports, and needs about five times the time and memory.

Combining models was not tried. It would multiply downloads, memory and licences for a gain nothing measured so far suggests.

### Architecture decisions

| Decision | Why | Rejected |
| --- | --- | --- |
| Separate Node process for analysis | `onnxruntime-node` blocks the event loop while it runs | Worker threads (share the app's memory and fate); in-process (stalls requests); a Python service |
| Jobs in MongoDB | Already there; survives restarts | Redis or a queue library |
| Exact cosine in memory | 508 tracks; microseconds | Vector database, approximate search; the deployed MongoDB has no vector search |
| Audio read back from object storage | Same path for new, old and retried tracks | Reusing upload temporary files, which would tie analysis to the upload request |
| Scores from the closest favourites | Keeps several tastes apart without storing anything | An average taste vector (blurs tastes); clustering |
| Audio only in untried and fallback picks | Agreed limit, so favourites behave as before | Re-weighting every pick |

## The model

| | |
| --- | --- |
| Base model | `laion/larger_clap_music_and_speech`, audio tower only |
| Weights used | [`Xenova/larger_clap_music_and_speech`](https://huggingface.co/Xenova/larger_clap_music_and_speech), revision `e9fd5ac1dbf3280936a7fc3ec8a020453ff184db`, `onnx/audio_model.onnx` (281,749,092 bytes, 32-bit floats, not quantised) |
| Licence | Apache-2.0 (base model). `@huggingface/transformers` is Apache-2.0, ONNX Runtime MIT |
| Runtime | `@huggingface/transformers` 4.4.0 (pinned), `onnxruntime-node` 1.31.1, `ffmpeg` on `PATH` |
| Version string | `clap-music-speech@e9fd5ac1/w10/mean-unit/1` |
| Output | 512 dimensions, stored as 2,048 bytes of little-endian Float32 |

The model's own licence should be re-read on its Hugging Face page before any commercial use; it was not reviewed beyond the declared tag.

**Installation.** Nothing to do by hand. On its first job the worker downloads `config.json`, `preprocessor_config.json` and the weights from the pinned revision into `NUXT_AUDIO_MODEL_DIR`, checks each against a SHA-256 in `server/audio/model.ts`, and only then renames it into place. Remote loading is then turned off in Transformers.js. The server needs to reach `huggingface.co` once; alternatively copy the directory in (layout: `<dir>/Xenova/larger_clap_music_and_speech/…`). Files already present are not re-hashed.

**Preprocessing and aggregation** (`server/audio/model.ts`):

1. The track's `high.m4a` rendition is decoded by `ffmpeg` to mono 48 kHz Float32.
2. It is cut into consecutive 10 s windows. If more than 5 s is left over, one more window covers the last 10 s. A shorter remainder is dropped. A track under 10 s is one window.
3. The CLAP processor turns each window into a 64-bin log-mel spectrogram (14 kHz ceiling; a short window is repeated and padded).
4. Each window's 512-d projected output is scaled to unit length, and the track's vector is their mean (not rescaled).

There is no volume normalisation and no other segment selection. The processor's random truncation never applies, as no window is longer than 10 s.

**Equivalence with the tested implementation.** The listening test used PyTorch. See [verification](#equivalence-with-the-listening-test).

**Known limitations.** CLAP was trained to match audio with text, not to judge musical similarity. Its windows carry no song structure, averaging hides a track that changes style, and remasters, covers and re-uploads are not treated specially beyond the near-identical threshold. It is not an audio fingerprint.

## Analysis pipeline

```
upload / replace / delete ──► audioTracksChanged() ──► syncAudioJobs() ──► audiojobs
                                                             ▲
app: supervisor (every 60 s) ────────────────────────────────┤
                       │ work waiting and no live worker      │
                       ▼                                      │
              node audio-worker.mjs ── claim ─► fetch ─► ffmpeg ─► CLAP ─► audioanalyses
```

### Parts

| Part | File |
| --- | --- |
| Worker process | `server/audio-worker/index.ts` |
| Model, decoding, windows | `server/audio/model.ts`, `server/audio/vectors.ts` |
| Jobs | `server/utils/audio/queue.ts` |
| Single-worker lock | `server/utils/audio/lock.ts` |
| Worker settings | `server/utils/audio/worker-config.ts` |
| Starting it from the app | `server/utils/audio/supervisor.ts`, `server/plugins/audio-worker.ts` |
| Bundling | `scripts/build-audio-worker.ts`, hooks in `nuxt.config.ts` |

The build writes `.output/server/audio-worker.mjs` beside the server. Development writes `.data/audio-worker.mjs` when Nuxt starts, so **worker code changes need a dev restart**. The worker's dependencies are not imported by the app, so `nitro.externals.traceInclude` lists the files Nitro must copy.

### Lifecycle

The app checks 20 s after starting, then every 60 s, and straight after an admin changes tracks. If jobs are claimable and no worker holds the lock, it forks one. The worker:

1. Lowers its priority to the minimum (inherited by inference threads and `ffmpeg`).
2. Takes the lock, or exits.
3. Loads the model on its first job and keeps it.
4. Claims jobs, up to the concurrency limit, and reconciles jobs with tracks every 60 s.
5. Exits after `NUXT_AUDIO_IDLE_SECONDS` without work, which frees the model's memory.

It stops on SIGTERM, SIGINT, or when the app that started it goes away: the current job is handed back without counting an attempt, at the next window boundary. A worker that exits with an error is restarted after 1, 2, 4 … 30 minutes.

### Jobs

One document per track and model version in `audiojobs`:

| Field | Meaning |
| --- | --- |
| `trackId`, `model` | Unique together |
| `fileDir` | The audio the job is about |
| `status` | `pending`, `running`, `done`, `failed` |
| `priority` | Changed or new (10), retried (5), backfill (0) |
| `attempts`, `availableAt`, `error` | Retry state |
| `leaseOwner`, `leaseExpiresAt` | Who has it, until when |
| `startedAt`, `finishedAt`, `durationMs` | Timing |

Index: `{ model, status, priority: -1, availableAt }`.

```
pending ──claim──► running ──success──► done
   ▲                  │
   ├──── error (attempt < 3), after 1 then 4 minutes
   │                  └── third error ──► failed ──"Retry failed"──► pending
   └── lease expired, stopped worker, replaced audio, "Reanalyse"
```

- A claim is a single `findOneAndUpdate`, so two workers cannot take one job.
- The lease lasts 5 minutes and is renewed about every 10 s. A `running` job whose lease ran out is claimable again. It may wait behind other jobs of the same priority.
- A job that has been claimed 3 times without finishing (it keeps crashing the worker) is marked `failed`.

### Results

`audioanalyses`, one per track and model version:

| Field | Meaning |
| --- | --- |
| `trackId`, `model` | Unique together |
| `fileDir` | The audio it was computed from |
| `embedding` | 2,048 bytes |
| `windows`, `analyzedAt` | |

A track's `fileDir` is a new directory on every audio replacement, so it identifies the audio. **No content hash is computed**: uploading identical audio again analyses it again.

### Locking

`audioworkers` holds one document. A worker takes it with a conditional upsert, renews it about every 10 s, and it lapses after 90 s of silence. A worker that finds it has lost it stops. This limits one worker per database, across machines, assuming their clocks roughly agree.

### Replacement, deletion, stale work

- A result is used only if its `fileDir` equals the track's current one and its `model` equals the current version. This check is made by every reader, so a late write is harmless.
- Before writing, the worker checks it still owns the job and the track still has that audio.
- `syncAudioJobs()` deletes results for deleted or replaced audio and jobs for deleted tracks, and requeues replaced ones. Track, album, artist and genre deletion and track upload and replacement call it directly; the request does not wait for it.

### Model versions

Changing the revision or preprocessing means changing `AUDIO_MODEL_VERSION` in `shared/utils/audio.ts`. Every track then gets a new job. Vectors of different versions are never compared: until a track has a new one it has no audio score, and its old result is deleted once the new one exists. During a reanalysis to the **same** version, the old result stays in use.

Adding a second model later fits the schema (`model` is part of each key), but the queue, index and scorer all assume one. That would be real work.

### Resources

| Limit | Default | Variable |
| --- | --- | --- |
| Inference threads | a quarter of the cores, 1 to 4 | `NUXT_AUDIO_THREADS` |
| Tracks at once | 1 | `NUXT_AUDIO_CONCURRENCY` (max 4) |
| Idle exit | 300 s | `NUXT_AUDIO_IDLE_SECONDS` |
| `ffmpeg` threads | 1 | fixed |
| Priority | lowest (nice 19) | fixed |

There is no memory limit. A whole decoded track is held in memory (about 11 MB per minute). Audio is written to a temporary file and removed after the job; leftovers are cleared at worker start.

### Caches

The app keeps an index of vectors in memory (`server/utils/audio/index-cache.ts`): the catalogue mean, centred unit vectors, 1,001 quantiles of pair similarity, and similarity rows computed on demand. It checks for changes (count and newest `analyzedAt`) at most every 30 s, reloads fully every 5 minutes, and is dropped at once when this process changes tracks. A change made by another app instance can take up to 5 minutes to show.

## Recommendation algorithm

Code: `server/utils/audio/scoring.ts` (audio), `server/utils/station.ts` (integration), `server/utils/station-score.ts` (unchanged).

### The existing station

Each call picks one song. A draw decides the slot:

| Slot | Share | Pool | Weight | Audio |
| --- | --- | --- | --- | --- |
| saved | 15% | saved or liked | chance | no |
| untried | 12% | never played, skipped, saved or liked | chance × 2 for a top genre × 2 for a new artist | **yes** |
| familiar | 60% | tried, liked artists | artist affinity × chance | no |
| fallback | 13%, and whenever a pool above is empty | liked artists or top genres | familiar weight, else genre score × chance | **yes** |
| fill | if still empty | anything fresh, then anything | chance | **yes** |

`chance` = track multiplier × worst artist penalty × ignored-offer multiplier. A song is then drawn from the pool in proportion to its weight.

**So audio affects about a quarter of picks** (untried and fallback), and in compare mode about half of those. When the familiar pool is empty, as for new listeners, its share goes to fallback and audio applies more often.

### Similarity

With `v` the stored track vectors and `m` their mean over the analysed catalogue:

```
c(t)      = (v(t) − m) / ‖v(t) − m‖
sim(a, b) = c(a) · c(b)                        cosine, −1 to 1
p(s)      = share of catalogue pairs with similarity below s      0 to 1
```

Subtracting the mean removes what all tracks share; this is how the listening test compared them. `p` is the calibration: it reads a similarity against this catalogue's own spread (up to 100,000 evenly spaced pairs, stored as 1,001 quantiles). On the 508-track catalogue the median pair is −0.03, 90% are below 0.39, 99% below 0.67.

### Favourites (references)

Every track with a positive taste score that is analysed and not disliked, strongest first, at most 100. The taste score is the station's own (likes 4, saves 3, plays, queueing and so on, halving every 30 days).

```
strength(r) = min(1, taste(r) / 4)
```

A track with `sim ≥ 0.95` to an already chosen reference is left out, so one recording in several versions counts once.

With fewer than **3** references, or fewer than **20** analysed tracks, audio is off for this pick.

### Match and factor

For a candidate `t`:

```
k           = clamp(floor(references / 3), 1, 3)
evidence(r) = strength(r) × (p(sim(t, r)) − 0.5)
match(t)    = 0.5 + mean of the k largest evidence(r), r ≠ t
rank(t)     = position of match(t) among all analysed candidates, 0 to 1 (ties share)
factor      = influence ^ (2·rank − 1)                            influence = 2 → 0.5 to 2
```

Only the closest few favourites count, so several tastes are each served rather than averaged. Weak favourites pull towards neutral. The **rank** step is deliberate: with many favourites every match is high, and ranking restores the spread. Its cost is that even nearly equal matches are spread over the full range.

### Disliked and skipped songs

Negatives are disliked tracks (weight 1) and tracks skipped early with "next" at least **2** times in 90 days whose taste score is not positive (weight 0.5). One skip does nothing. For each negative `n`:

```
if p(sim(t, n)) > 0.9 and p(sim(t, n)) > the candidate's closest favourite:
    negative = influence ^ −( weight × (p − 0.9) / 0.1 )
```

Only the strongest applies. Then `factor = clamp(factor × negative, 1/influence, influence)`.

### Repetition

If `sim(t, u) ≥ 0.95` for a track `u` played in the last 24 h or still queued, `factor × 0.5`. This is applied after the clamp, so the lowest possible factor is 0.25. It only affects the slots audio applies to. The existing rules (no repeats within a day, spread artists) are unchanged, as is artist diversity.

### Using it

```
final weight = existing weight × factor        (untried, fallback, fill; audio arm)
final weight = existing weight                 (otherwise)
```

A track without analysis has factor 1. Since ranking centres factors around 1, it is neither favoured nor punished on average. Any error in loading or scoring is logged and the pick proceeds without audio.

**Cold start:** fewer than three favourites means the existing station alone.

### Worked example

Nine favourites, so `k = 3`, and `influence = 2`.

A candidate is closest to: a liked song (strength 1, p = 0.95), a finished play (strength 0.25, p = 0.98), a saved song (0.75, p = 0.70).

```
evidence = 1 × 0.45 = 0.45,  0.25 × 0.48 = 0.12,  0.75 × 0.20 = 0.15
match    = 0.5 + 0.24 = 0.74
rank     = say 0.90 among candidates
factor   = 2 ^ 0.8 = 1.74
```

In the untried slot with existing weight 4 (a new artist in a top genre), the weight becomes 6.96. A candidate ranked 0.10 gets factor 0.57 and weight 2.3, about a third as likely as the first. If the second were also nearly identical to a song just played, it would be 0.29.

### Modes

- **off** — the existing station. No vectors are loaded. A test compares 300 seeded picks with a frozen copy of the earlier code.
- **compare** (default) — each pick is put in the `audio` or `control` arm at random (`compareShare`). Both arms record the audio score.
- **on** — every pick is in the audio arm.

An account override replaces the mode for one user.

**The default is compare**, so audio starts influencing picks as soon as analysis exists. Set it to off to change nothing.

### Settings

Stored in `audiosettings`, edited under Admin → Audio Analysis. Every change raises a version number that is recorded with each pick.

| Setting | Default | Range | Effect |
| --- | --- | --- | --- |
| `mode` | compare | off, compare, on | See above |
| `compareShare` | 0.5 | 0–1 | Share of picks in the audio arm |
| `influence` | 2 | 1–4 | Factor range `1/x` to `x`; 1 disables audio entirely |
| `maxReferences` | 3 | 1–10 | Upper limit of `k` |
| `minReferences` | 3 | 1–20 | Favourites needed |
| `nearDuplicate` | 0.95 | 0.8–1 | Near-identical threshold |
| `repetitionFactor` | 0.5 | 0.05–1 | Repetition penalty |
| `negativeSkips` | 2 | 2–10 | Skips before a song counts against similar ones |
| `negativeFrom` | 0.9 | 0.5–0.99 | How close to a negative before it matters |

Not configurable: full-strength score 4, 100 references, 3 references per extra `k`, skip weight 0.5, 20 analysed tracks.

The 0.95 threshold comes from the real distribution: five pairs of the same recording score 0.998 to 1.0, and the closest different songs 0.954 and below (one pair lies above 0.95). The other numbers are judgement, not fitted to data.

### What is recorded

Each `recommendations` document has a `context`: the slot; taste score, track multiplier, artist penalty, ignored multiplier, chance and existing weight; final weight, pool size and share; mode, override, arm and settings version; and the audio part: model, whether available and applied, fallback reason or error, match, rank, references with similarity, percentile and strength, any negative or repetition penalty, and the factor. Picks made before this have none.

## Sound facts on "Your listening"

The listening page (and the admin view of a user) has a "How your music sounds" panel, computed per request by `server/utils/audio/facts.ts` from the songs played in the chosen period (at most the 100 most played). It is shown only when at least 5 of them are analysed, and does not depend on the station's mode.

| Fact | How it is chosen |
| --- | --- |
| Sound range | Mean percentile of all pairs of those songs. 0.65 and up is "close to one sound", 0.45 and up "a bit of variety", below that "all over the map". The limits are judgement. |
| Signature song | Highest mean similarity to the others, weighted by their plays |
| Odd one out | Lowest of the same |
| Sound twins | Most alike pair with no artist in common, below 0.95, shown only from the 90th percentile |
| Never played, sounds familiar | Closest playable, never played, not disliked song to the signature song, by another artist, below 0.95 to it and to every song in the list, from the 90th percentile |

These describe what the vectors consider alike. They are not mood or genre judgements, and nothing has tested whether listeners agree with them. If analysis is missing or fails, the panel is left out.

## Behavioural tracking

### Time, coverage, completion

`shared/utils/coverage.ts`, used by `app/plugins/player.ts`:

- **Listened seconds** — all time heard, repeats included. Capped at 10 × the duration.
- **Covered seconds** — the union of the parts heard. Never more than the duration.
- **Completed** — the track ended and at least 90% was covered. The server checks `coveredSeconds` again.

Hearing the first 30% three times is 90% listened, 30% covered, not completed. Repeats raise the play's value in the taste score (listened ÷ duration, capped at 1) without marking it completed.

Progress is measured from the audio element's `timeupdate`, `seeking` and `seeked` events, which keep firing when a tab is hidden, as well as a timer. A step counts if it is no longer than the real time that passed (times the playback rate) plus 1 s, so rare updates lose nothing and jumps do not count. A seek drops the starting point.

A play is saved once it reaches the smaller of 30 s or 30% (plus 1 s) of listened time, and updated when it ends.

### Recommendation lifecycle

`selectedAt` → `queuedAt` → `startedAt` → `listenedAt` / `completed`, or `skippedAt`, `rejectedAt` ("Not for me"), `discardedAt` (replaced before playing). A pick that never started does not count against the song.

### Preference signals

Positive: like, save, playlist add, queue, search click, finished or longer plays. Negative: early skip, unsave, playlist removal, dislike. A play seeked to the end without being heard is neither. Skips from other end reasons (starting something else, closing the page) count nothing. Listening parties count at 0.1.

### Handoff, reload, parties

A handoff carries the session id, listened seconds and up to 50 covered intervals, so a play continued on another device or after a reload remains one play. A device running older code sends no intervals: coverage restarts at zero there, which can only under-count. Party synchronisation seeks, and seeks do not count. The handoff is disabled in development, as before.

### Historical data

Plays recorded earlier have no `coveredSeconds` and are not changed. Before this work, 51 of 349 "completed" plays had under 90% listened, probably from seeking; there is not enough information to correct them, and they still count. The listening summary's "finished" count uses `completed` alone for new plays and the old rule for old ones.

Browser tabs still running the old client send no coverage; the server then applies the 90% rule to listened seconds.

### Privacy and deletion

No audio or listening data leaves the server. Vectors describe tracks, not people, and no taste profile is stored: it is worked out for each pick. The recorded pick context does describe taste, and admins can read it per account under Admin → Audio Analysis → Station picks. Deleting a user (`server/utils/user-data.ts`) removes their plays, activity, recommendations with context, ratings, handoff, playlists and account override.

## Administration and operations

### Admin pages

- **Audio Analysis** — coverage, job counts, worker status, running and failed jobs, retry, reanalyse one or all, model details, mode, settings, account overrides.
- **Similar tracks** — nearest tracks to a chosen one, with similarity and a player.
- **Station picks** — an account's latest 50 picks, why each was made, and outcome counts by mode, arm and slot.

The APIs are under `/api/admin/audio/` and listed in the OpenAPI document.

### Environment variables

| Variable | Default | Purpose |
| --- | --- | --- |
| `NUXT_AUDIO_WORKER` | on in production, off in development | Whether the app starts the worker |
| `NUXT_AUDIO_MODEL_DIR` | `.data/audio-models`, relative to the working directory | Model files |
| `NUXT_AUDIO_THREADS`, `NUXT_AUDIO_CONCURRENCY`, `NUXT_AUDIO_IDLE_SECONDS` | see above | Limits |
| `NUXT_AUDIO_WORKER_PATH` | found next to the server | Only if the server is started unusually |

The worker also reads `NUXT_MONGODB_URI`, the `NUXT_S3_*` settings (all four of endpoint, bucket, key and secret to read from S3) and otherwise `NUXT_PUBLIC_MEDIA_BASE_URL`. It reads the process environment only, not values set in `nuxt.config.ts`.

### Deployment

1. `bun install`, then `bun run build`.
2. Check `ffmpeg` is on `PATH`.
3. Set `NUXT_AUDIO_MODEL_DIR` to a directory that **survives deployments** and is writable. Otherwise 282 MB is downloaded each time.
4. Allow about 1 GB of extra memory while analysis runs, and outbound access to `huggingface.co` for the first run.
5. Start as before (`node .output/server/index.mjs`). Analysis begins after 20 s.
6. Watch Admin → Audio Analysis.

The build copies the Linux x64 and arm64 (and macOS arm64) ONNX binaries that Nitro finds; only Linux x64 was tested. No container configuration exists in the repository.

### Running the worker by hand

From the built server, with the same environment as the app:

```sh
node .output/server/audio-worker.mjs --backfill        # analyse what is waiting, then exit
node .output/server/audio-worker.mjs --status
node .output/server/audio-worker.mjs --retry-failed --backfill
node .output/server/audio-worker.mjs --reanalyze --backfill
```

Without `--backfill` it waits for the idle timeout. To run it on another machine, give it the same database and storage settings and set `NUXT_AUDIO_WORKER=off` on the app.

In development the worker is off. With `.env` pointing at a shared database, `NUXT_AUDIO_WORKER=on` would analyse that database's tracks.

**Stopping and disabling:** send SIGTERM to the worker process. To keep it off, set `NUXT_AUDIO_WORKER=off` and restart the app. Existing results stay in use.

**Influence and modes:** Admin → Audio Analysis. Changes apply to the next pick.

### Troubleshooting

| Symptom | Check |
| --- | --- |
| Nothing analysed | `NUXT_AUDIO_WORKER`; the app log for `[audio-worker]` and `Audio worker` lines |
| "Audio worker file not found" | Set `NUXT_AUDIO_WORKER_PATH` |
| "Another worker is running" | A live worker holds the lock; it lapses 90 s after that worker dies |
| Every job fails with a download error | Storage settings or media URL |
| Every job fails loading the model | Disk space, access to `huggingface.co`, hash mismatch (delete the `.part` or the model directory) |
| Picks say "not-enough-favourites" | The account has fewer than three analysed favourites |
| A job stays `running` | Its lease lapses after 5 minutes and it is taken over |

### Rollback

1. Set the mode to **off**: the station is as before, at once.
2. `NUXT_AUDIO_WORKER=off` stops analysis.
3. To remove the code, revert the commits, then drop `audioanalyses`, `audiojobs`, `audioworkers`, `audiosettings`, and if wanted `recommendations.context`. Delete the model directory.

The playback tracking changes are independent of audio and worth keeping.

## Performance and verification

Measured on 2026-12-29 on the development machine, not a production server: AMD Ryzen 9 3900X (12 cores, 24 threads), Linux 7.1, Node 22.23.2, MongoDB 7.0.43 on the same machine, the GPU unused. The database was a throwaway copy of the catalogue (508 tracks) with made-up listening history. Storage was either a local web server or a small local stand-in for S3, so **network and real SeaweedFS times are not included**. Single runs; treat them as indicative.

### Analysis

| Measure | Result |
| --- | --- |
| Model download | 282 MB, once |
| Model load | 3.3 to 4.2 s |
| Time per track (4 threads) | average 2.9 s, longest 11 s, while builds and tests were also running |
| Full backfill of 508 tracks | about 25 minutes of processing (average × tracks; the run was interrupted on purpose several times) |
| Result | 508 of 508 analysed, none failed |
| Worker memory | 670 to 920 MB resident |
| Worker CPU | about 4.9 cores of 24 threads, at nice 19 |
| App memory | 127 MB before loading vectors, 175 to 182 MB after |

### Storage

2,260 bytes per analysis document (about 1.1 MB for 508 tracks) and about 700 bytes per recorded recommendation on average. Estimated for vectors: 23 MB at 10,000 tracks, 113 MB at 50,000, 226 MB at 100,000.

### Latency (milliseconds, median / 95th percentile)

| Request | Idle | While analysing |
| --- | --- | --- |
| Station, audio off | 11 / 14 | 11 / 14 |
| Station, audio on | 21 / 26 | 24 / 28 (one request 256) |
| Health | 1.9 / 2.2 | 2.0 / 2.4 |
| Search | 5.0 / 6.1 | 5.3 / 6.5 |
| First 256 KB of a track | 2.9 / 4.0 | 2.1 / 2.7 |
| Uploading a 200 s MP3 (five runs) | 2,547 to 2,695 | 2,603 to 2,708 |

The first station pick after the vectors are dropped took 280 ms. Playback comes from object storage, not the app; it was checked only as a ranged download from the stand-in.

### How it scales

Index and scoring alone, synthetic vectors, 100 favourites:

| Tracks | Building the index | First pick | Later picks |
| --- | --- | --- | --- |
| 508 | 70 ms | 70 ms | 23 ms |
| 2,000 | 180 ms | 196 ms | 82 ms |
| 5,000 | 387 ms | 502 ms | 184 ms |
| 10,000 | 826 ms | 995 ms | 398 ms |

These run on the app's main thread. Past a few thousand tracks the scoring should be optimised. An earlier version computed a similarity row per candidate and took 65 s for a first pick at 10,000; this benchmark found it.

### Equivalence with the listening test

All 508 tracks analysed by the Node worker were compared with the PyTorch vectors behind the listening test:

- Window counts identical for 508 of 508.
- Cosine between the two vectors of a track: 1.000000 (minimum and median); largest difference in any value 6.9 × 10⁻⁷.
- Centred pairwise similarities: largest difference 5.4 × 10⁻⁶.
- Top 1, 5 and 10 neighbours identical for every track.

### Automated tests

`bun run test` runs `tests/*.test.ts` against a temporary `mongod` (30 tests). The two worker tests need `TEST_AUDIO_MODEL_DIR`; without it they are skipped.

| File | Covers |
| --- | --- |
| `coverage.test.ts` | Repeats against coverage, rare updates, seeks, playback rate, merging parts |
| `audio-scoring.test.ts` | Limits, several tastes, strength, fallbacks, duplicates, negatives, repetition, calibration, windows, packing |
| `audio-database.test.ts` | Jobs, atomic claims, replacement, stale results, deletion, retries, expired leases, lock, index invalidation, settings, user deletion |
| `station.test.ts` | Off mode equals the earlier code over 300 picks; which slots change; compare arms; overrides; no analysis |
| `audio-worker.test.ts` | The real worker and model: new tracks, a failing one, replacement, a second worker, a killed worker, a clean stop |

### Manual checks on the built server

Driven through HTTP and headless Chrome, with the build copied outside the repository so it could not use the repository's packages:

- The app started the worker, which downloaded and verified the model and analysed the catalogue.
- SIGTERM to the app stopped the worker cleanly; a killed worker's job was later taken over.
- `NUXT_AUDIO_WORKER=off` started none. `nuxt dev` built and ran the worker.
- Upload, audio replacement and deletion through the admin API, with S3 storage (the stand-in).
- Player: the first 30% three times (180 s listened, 60 s covered, not completed); a whole song in a hidden tab (completed); a seek to the end after 3 s (not recorded); the middle 30% skipped over (134 of 191 s, not completed); a reload half way (one play, completed).
- Admin pages: mode, influence, override, neighbours and the reasons for a pick. Screenshots were inspected.

`bun run typecheck` and `bun run build` pass. The build warns about a duplicated `REFRESH_TOKEN_TTL_MS` import, which predates this work.

### Not verified

- Anything on the production server: hardware, memory headroom, how it is deployed, real SeaweedFS, real network.
- Containers (none are configured here), macOS or ARM.
- Listening parties in a browser, and a handoff between two real devices (a reload was tested).
- Long background sessions, minimised windows, and phones that suspend the page. The hidden-tab test lasted under a minute.
- Several app instances (only the lock that serves them).
- Whether recommendations are better. Nothing here measures that.

**To verify in production:**

1. Note the server's free memory; there should be at least 1.5 GB spare.
2. Deploy with `NUXT_AUDIO_MODEL_DIR` on persistent disk, and set the station mode to **off** first if you want to watch analysis alone.
3. Within a minute the log should show `[audio-worker] Model loaded`. If not, see troubleshooting.
4. Under Admin → Audio Analysis, coverage should climb; note seconds per track and worker memory.
5. While it runs, play music, upload a track and use the station; nothing should feel slower.
6. Open Similar tracks for a few songs you know.
7. Set the mode to **compare**. After some listening, open Station picks and check "Why".
8. Play a song with the window minimised for its whole length, then check it appears as completed in your listening history.

## Independent review notes

### Known bugs and limitations

- **Small effect.** Audio changes about a quarter of picks (an eighth in compare mode). It will be slow to show in outcomes.
- **Ranking spreads small differences** over the full factor range, even when candidates are about equally alike.
- A job left by a killed worker is retaken only in queue order, so during a backfill it may wait to the end.
- Rebuilding the index blocks the app briefly (about 70 ms now). During a backfill it happens up to every 30 s.
- A change from another app instance can take 5 minutes to reach the index.
- Identical audio uploaded again is analysed again; there is no content hash.
- Model files are hashed when downloaded, not on later starts.
- The worker has no memory limit, and holds each decoded track in memory.
- Outcome comparison is only a table of counts per account. There are no early-skip, save or replay rates, and no significance tests.
- Listened time now includes repeats, so listening totals can be higher than before.
- Running `bun run dev` against a shared database writes analysis jobs to it when you open the Audio Analysis page or change tracks, though the worker stays off.

### Assumptions

- The production server has Linux x64, `ffmpeg`, about 1.5 GB to spare and can reach Hugging Face once.
- `fileDir` changes whenever audio changes (true of the current admin endpoints).
- `high.m4a` exists for every track.
- Machines sharing a database have roughly the same time.
- The listening test's preference for CLAP's way of comparing carries over to picking next songs.

### Failure modes to watch

- Memory pressure: the worker is the large new consumer. Lower threads or turn it off.
- A track that crashes the worker is given up after three claims, but each crash delays others.
- If storage is unreachable for long, jobs fail after three tries and need "Retry failed".
- Audio pulling the station towards one sound. Influence, familiar and saved picks limit it; watch artist and genre variety.

### Deviations from the plan

- The default mode is **compare**, not off.
- Home page recommendations are unchanged; only Your Station uses audio.
- The model is fed by re-reading stored audio, not the upload's temporary file.
- Preference strength enters as `strength × (percentile − 0.5)`. A first version divided by the strengths, which cancelled them out when all favourites were weak; a test caught it.
- The repetition penalty may take a factor below the 0.5 limit (to 0.25).
- Negative signals only apply when a song is closer to the negative than to any favourite.
- A skipped song the listener otherwise likes is not used as a negative.

### Technical debt

- The listening test (pages, API, data) is temporary and still present.
- One model is assumed by the queue, index and scorer, though the data has a `model` field.
- The worker repeats a little of the app's configuration reading, and is bundled by a separate esbuild step.
- `tests/fixtures/station-v1.ts` is a frozen copy of the old station; delete it once "off equals before" no longer matters.
- There is no CI; tests run by hand.

### Decisions to revisit with real data

- `influence` (2), `minReferences` (3), `nearDuplicate` (0.95), the negative settings and skip weight: all judgement.
- Whether audio should also touch familiar picks, or the untried share should grow.
- Whether ranking should give way to a gentler mapping.
- Whether CLAP holds up; MuQ-MuLan scored slightly higher in the test.
- Turning compare into on, or off.

### Source files

| Component | Files |
| --- | --- |
| Model and vectors | `server/audio/`, `shared/utils/audio.ts` |
| Worker | `server/audio-worker/index.ts`, `server/utils/audio/{queue,lock,worker-config,supervisor}.ts`, `server/plugins/audio-worker.ts`, `scripts/build-audio-worker.ts`, `nuxt.config.ts` |
| Data | `server/models/audio-{analysis,job,worker,settings}.ts`, `server/models/recommendation.ts` |
| Scoring | `server/utils/audio/{index-cache,scoring,settings}.ts`, `server/utils/station.ts`, `server/api/user/station.get.ts` |
| Tracking | `shared/utils/coverage.ts`, `app/plugins/player.ts`, `server/api/user/playback-events/index.post.ts`, `server/utils/{handoff,recommendations,listening,user-data}.ts` |
| Admin | `app/pages/admin/audio/`, `server/api/admin/audio/` |
| Tests | `tests/` |

### For an independent reviewer

1. `measure()` and the media event listeners in the player: can any path count audio that was not heard, or lose audio that was?
2. `completeJob` and `syncAudioJobs`: any interleaving that stores a result for the wrong audio? (Readers check `fileDir` regardless.)
3. The scoring formulas against real picks: do the references and factors make musical sense?
4. The worker's memory and CPU on the real server.
5. Whether the context stored per pick is acceptable to keep, and for how long. It is never pruned.
