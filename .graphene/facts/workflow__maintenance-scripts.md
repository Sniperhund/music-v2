---
category: workflow
subject: maintenance-scripts
---

One-off maintenance scripts are Python in scripts/, run with `uv run` (inline script dependencies, settings from .env). scripts/remove_lyric_credits.py strips imported credit lines (作词/作曲 etc.) from track lyrics, asking per track before writing; it writes to Mongo directly, so verification.lyrics is left as it was (the admin PATCH would reset it).
