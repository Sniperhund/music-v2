# /// script
# requires-python = ">=3.10"
# dependencies = ["boto3", "pymongo", "python-dotenv"]
# ///
"""Audit the media bucket with uv run scripts/audit_orphaned_media.py."""

import argparse
import json
import os
from collections import Counter
from contextlib import closing
from pathlib import Path, PurePosixPath

import boto3
from botocore.config import Config
from botocore.exceptions import BotoCoreError, ClientError
from dotenv import load_dotenv
from pymongo import MongoClient
from pymongo.errors import PyMongoError


AUDIO_RENDITIONS = {
    "low.m4a": "Low AAC (96 kbps)",
    "mid.m4a": "Mid AAC (192 kbps)",
    "high.m4a": "High AAC (320 kbps)",
    "low.mp3": "Low MP3 (128 kbps)",
    "mid.mp3": "Mid MP3 (256 kbps)",
}
AUDIO_TYPES = ("Original audio", *AUDIO_RENDITIONS.values(), "Other audio")
IMAGE_EXTENSIONS = {".avif", ".gif", ".heic", ".jpeg", ".jpg", ".png", ".svg", ".webp"}
AUDIO_EXTENSIONS = {".aac", ".aif", ".aiff", ".alac", ".flac", ".m4a", ".mp3", ".ogg", ".opus", ".wav", ".wma"}


def setting(name, default=""):
    return os.getenv(f"NUXT_{name}") or os.getenv(name) or default


def media_references(database, collection, field):
    return {
        value
        for document in database[collection].find({}, {field: 1, "_id": 0})
        if isinstance(value := document.get(field), str) and value
    }


def has_track_reference(key, tracks):
    directory, slash, _ = key.rpartition("/")
    while slash:
        if directory in tracks:
            return True
        directory, slash, _ = directory.rpartition("/")
    return False


def display_size(size):
    if size >= 1_000_000_000:
        return f"{size:,} bytes ({size / 1_000_000_000:.3f} GB)"
    if size >= 1_000_000:
        return f"{size:,} bytes ({size / 1_000_000:.2f} MB)"
    return f"{size:,} bytes"


def media_type(key, album_covers, artist_images, tracks):
    if key in album_covers or key.startswith("album/"):
        return "Album covers"
    if key in artist_images or key.startswith("artists/"):
        return "Artist images"

    path = PurePosixPath(key.lower())
    if key.startswith("tracks/") or has_track_reference(key, tracks):
        if path.suffix in IMAGE_EXTENSIONS or path.stem == "cover":
            return "Track covers"
        if path.stem == "original":
            return "Original audio"
        if path.name in AUDIO_RENDITIONS:
            return AUDIO_RENDITIONS[path.name]
    if path.suffix in AUDIO_EXTENSIONS:
        return "Other audio"
    return "Other objects"


def print_media_totals(objects, album_covers, artist_images, tracks):
    counts = Counter()
    sizes = Counter()
    for key, size in objects.items():
        category = media_type(key, album_covers, artist_images, tracks)
        counts[category] += 1
        sizes[category] += size

    def row(label, count, size, indent=""):
        print(f"{indent}{label}: {count:,} objects, {display_size(size)}")

    print("\nStorage by media type (all objects)")
    for category in ("Track covers", "Album covers", "Artist images"):
        row(category, counts[category], sizes[category])
    audio_count = sum(counts[category] for category in AUDIO_TYPES)
    audio_size = sum(sizes[category] for category in AUDIO_TYPES)
    row("Audio total", audio_count, audio_size)
    for category in AUDIO_TYPES:
        row(category, counts[category], sizes[category], indent="  ")
    row("Other objects", counts["Other objects"], sizes["Other objects"])


def main():
    parser = argparse.ArgumentParser(description="Report S3 media storage by type and find objects without a MongoDB reference.")
    parser.add_argument("--list-orphans", action="store_true", help="Print each orphaned key and size.")
    args = parser.parse_args()
    load_dotenv(Path(__file__).resolve().parents[1] / ".env")

    required = ("MONGODB_URI", "S3_ENDPOINT", "S3_BUCKET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY")
    settings = {name: setting(name) for name in required}
    missing = [f"NUXT_{name}" for name, value in settings.items() if not value]
    if missing:
        parser.exit(1, f"Missing configuration: {', '.join(missing)}\n")

    bucket = settings["S3_BUCKET"]
    try:
        with closing(boto3.client(
            "s3",
            endpoint_url=settings["S3_ENDPOINT"],
            region_name=setting("S3_REGION", "us-east-1"),
            aws_access_key_id=settings["S3_ACCESS_KEY_ID"],
            aws_secret_access_key=settings["S3_SECRET_ACCESS_KEY"],
            config=Config(s3={"addressing_style": "path"}),
        )) as s3:
            pages = s3.get_paginator("list_objects_v2").paginate(Bucket=bucket)
            objects = {obj["Key"]: obj["Size"] for page in pages for obj in page.get("Contents", [])}
    except ClientError as error:
        parser.exit(1, f"S3 listing failed ({error.response['Error']['Code']}).\n")
    except (BotoCoreError, ValueError) as error:
        parser.exit(1, f"S3 listing failed ({type(error).__name__}).\n")

    try:
        with MongoClient(settings["MONGODB_URI"], serverSelectionTimeoutMS=10_000) as client:
            database = client.get_default_database(default="test")
            album_covers = media_references(database, "albums", "file")
            artist_images = media_references(database, "artists", "file")
            tracks = media_references(database, "tracks", "fileDir")
    except (PyMongoError, ValueError) as error:
        parser.exit(1, f"MongoDB read failed ({type(error).__name__}).\n")

    images = album_covers | artist_images
    orphans = {
        key: size
        for key, size in objects.items()
        if key not in images and not has_track_reference(key, tracks)
    }
    print(f"Bucket: {bucket} | MongoDB database: {database.name}")
    print(f"Scanned: {len(objects):,} objects, {display_size(sum(objects.values()))}")
    print(f"Orphaned: {len(orphans):,} objects, {display_size(sum(orphans.values()))}")
    print_media_totals(objects, album_covers, artist_images, tracks)
    if args.list_orphans:
        print("\nOrphaned objects")
        for key, size in sorted(orphans.items()):
            print(f"{size:>12,} bytes  {json.dumps(key, ensure_ascii=False)}")


if __name__ == "__main__":
    main()
