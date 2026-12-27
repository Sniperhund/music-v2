# /// script
# requires-python = ">=3.10"
# dependencies = ["pymongo", "python-dotenv"]
# ///
"""Remove credit lines from lyrics with uv run scripts/remove_lyric_credits.py."""

import os
import re
from pathlib import Path

from dotenv import load_dotenv
from pymongo import MongoClient

TIMESTAMPS = re.compile(r"^\s*(?:\[[\d:.]+\]\s*)*")
CREDIT = re.compile(
    r"""(?:
        # Chinese or Japanese label, such as "作词 : Name"
        [^:：]{0,8}[\u3040-\u30ff\u4e00-\u9fff][^:：]{0,8}[:：]
        # English label, such as "Composer: Name" or "Produced by: Name"
        | (?:lyrics|lyricist|music|composer|composed|written|writer|producer|produced
            |arranger|arranged|mixed|mixing|mastered|mastering|OP|SP)(?:\s+by)?\s*[:：]
        # "Written by Name", only with a capitalised name so sung lines don't match
        | (?:written|composed|produced|arranged)\s+by\s+(?-i:[A-Z])
    )\s*\S""",
    re.IGNORECASE | re.VERBOSE,
)


CONTEXT = 3


def is_credit(line):
    return CREDIT.match(TIMESTAMPS.sub("", line)) is not None


def print_preview(lines):
    """Print each credit line, marked with "-", among the lyrics around it."""
    credits = [i for i, line in enumerate(lines) if is_credit(line)]
    shown = sorted({
        j for i in credits for j in range(max(i - CONTEXT, 0), min(i + CONTEXT + 1, len(lines)))
    })
    previous = -1
    for i in shown:
        if i > previous + 1:
            print("    ...")
        marker = "-" if i in credits else " "
        print(f"  {marker} {lines[i].strip()}")
        previous = i
    if previous < len(lines) - 1:
        print("    ...")


def main():
    load_dotenv(Path(__file__).resolve().parents[1] / ".env")
    uri = os.getenv("NUXT_MONGODB_URI") or os.getenv("MONGODB_URI")
    if not uri:
        raise SystemExit("Missing configuration: NUXT_MONGODB_URI")

    with MongoClient(uri, serverSelectionTimeoutMS=10_000) as client:
        tracks = client.get_default_database(default="test")["tracks"]
        found = []
        for track in tracks.find({"lyrics.text": {"$type": "string"}}, {"name": 1, "lyrics.text": 1}):
            lines = track["lyrics"]["text"].split("\n")
            if any(map(is_credit, lines)):
                found.append((track, lines))

        print(f"Found credits in {len(found)} tracks.")
        updated = 0
        for index, (track, lines) in enumerate(found, 1):
            print(f"\n[{index}/{len(found)}] {track.get('name')}")
            print_preview(lines)

            kept = "\n".join(line for line in lines if not is_credit(line))
            if not kept.strip():
                print("  Nothing else is left, so the track will have no lyrics.")

            answer = input("Remove these lines? [Y/n/q] ").strip().lower()
            if answer == "q":
                break
            if answer not in ("", "y"):
                continue

            change = {"$set": {"lyrics.text": kept}} if kept.strip() else {"$unset": {"lyrics": ""}}
            # Matching the old text avoids overwriting an edit made since the scan.
            result = tracks.update_one({"_id": track["_id"], "lyrics.text": track["lyrics"]["text"]}, change)
            if result.matched_count:
                updated += 1
            else:
                print("  Skipped: the lyrics changed since the scan.")

        print(f"\nUpdated {updated} tracks.")


if __name__ == "__main__":
    try:
        main()
    except (KeyboardInterrupt, EOFError):
        print("\nStopped.")
