# /// script
# requires-python = ">=3.10"
# dependencies = ["boto3", "python-dotenv"]
# ///
"""Remove audio renditions that uploads no longer create with uv run scripts/remove_extra_renditions.py."""

import argparse
import os
from contextlib import closing
from pathlib import Path, PurePosixPath

import boto3
from botocore.config import Config
from botocore.exceptions import BotoCoreError, ClientError
from dotenv import load_dotenv


EXTRA = {"low.mp3", "mid.mp3", "low.m4a"}
REQUIRED = {"high.m4a", "mid.m4a"}


def setting(name, default=""):
    return os.getenv(f"NUXT_{name}") or os.getenv(name) or default


def plan_removal(objects):
    folders = {}
    for key, size in objects.items():
        path = PurePosixPath(key)
        folders.setdefault(str(path.parent), {})[path.name] = size

    removable, skipped = {}, []
    for folder, files in sorted(folders.items()):
        extra = EXTRA & files.keys()
        if not extra:
            continue
        has_original = any(PurePosixPath(name).stem == "original" for name in files)
        if has_original and REQUIRED <= files.keys():
            removable.update({f"{folder}/{name}": files[name] for name in extra})
        else:
            skipped.append(folder)
    return removable, skipped


def main():
    parser = argparse.ArgumentParser(description="Remove the MP3 and AAC 96 renditions of tracks. Lists only, unless --delete is given.")
    parser.add_argument("--delete", action="store_true", help="Delete the listed objects. This cannot be undone.")
    args = parser.parse_args()
    load_dotenv(Path(__file__).resolve().parents[1] / ".env")

    required = ("S3_ENDPOINT", "S3_BUCKET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY")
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
            pages = s3.get_paginator("list_objects_v2").paginate(Bucket=bucket, Prefix="tracks/")
            objects = {obj["Key"]: obj["Size"] for page in pages for obj in page.get("Contents", [])}
            removable, skipped = plan_removal(objects)

            for key, size in removable.items():
                print(f"{size:>12,} bytes  {key}")
            for folder in skipped:
                print(f"Skipped, original, high.m4a or mid.m4a is missing: {folder}")
            total = sum(removable.values())
            print(f"Bucket: {bucket} | {len(removable):,} objects, {total:,} bytes ({total / 1_000_000_000:.3f} GB)")

            if not args.delete:
                print("Nothing was deleted. Run with --delete to remove these objects.")
                return

            keys = list(removable)
            failed = 0
            for index in range(0, len(keys), 1000):
                batch = [{"Key": key} for key in keys[index:index + 1000]]
                failed += len(s3.delete_objects(Bucket=bucket, Delete={"Objects": batch}).get("Errors", []))
    except ClientError as error:
        parser.exit(1, f"S3 request failed ({error.response['Error']['Code']}).\n")
    except (BotoCoreError, ValueError) as error:
        parser.exit(1, f"S3 request failed ({type(error).__name__}).\n")

    print(f"Deleted {len(keys) - failed:,} objects.")
    if failed:
        parser.exit(1, f"Unable to delete {failed:,} objects.\n")


if __name__ == "__main__":
    main()
