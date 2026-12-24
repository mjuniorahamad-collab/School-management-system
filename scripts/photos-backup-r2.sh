#!/usr/bin/env bash
# Production photo backup: incremental, encrypted copy of Supabase Storage
# objects under the `photos/` prefix to Cloudflare R2.
#
# Designed for the scheduled GitHub Actions workflow
# (.github/workflows/photos-backup.yml), and runnable locally with the same
# environment variables.
#
# Required environment variables:
#   SUPABASE_STORAGE_URL          Storage API base URL, e.g.
#                                 https://<project-ref>.supabase.co/storage/v1
#   SUPABASE_SERVICE_ROLE_KEY     Server-side service_role key (never printed)
#   SUPABASE_BUCKET               Private bucket that holds the photos
#   AGE_PUBLIC_KEY                age recipient public key (age1...)
#   R2_ACCOUNT_ID                 Cloudflare R2 account id
#   R2_ACCESS_KEY_ID              R2 API token access key (Object Read & Write)
#   R2_SECRET_ACCESS_KEY          R2 API token secret
#   R2_BUCKET                     Private R2 bucket name
#
# Optional:
#   R2_ENDPOINT                   S3 endpoint override
#                                 (default: https://<R2_ACCOUNT_ID>.r2.cloudflarestorage.com)
#
# Bucket layout:
#   photos/objects/<path without photos/>.age          current encrypted photo
#   photos/objects/<path without photos/>.age.sha256   SHA-256 sidecar
#   photos/trash/<UTC run stamp>/<...>.age(.sha256)    deleted/replaced copies
#   photos/state/index.json                            path + timestamp + size index
#
# Incremental rule: an object is uploaded only when it is new, or when its
# updated_at/size differs from the previous index. Unchanged objects are not
# downloaded. Deleted or replaced versions are copied (server-side) to trash/
# before the active backup changes; R2 lifecycle removes trash/ after 30 days.
# The index is replaced only after every upload and trash move succeeds.
#
# Secrets are passed only to child processes or a private curl config file, and
# are never printed. Plaintext photo bytes exist only in a private temp dir and
# are deleted as soon as encryption finishes.
set -euo pipefail

fail() {
  echo "photos-backup-r2: $*" >&2
  exit 1
}

for var in SUPABASE_STORAGE_URL SUPABASE_SERVICE_ROLE_KEY SUPABASE_BUCKET AGE_PUBLIC_KEY R2_ACCOUNT_ID R2_ACCESS_KEY_ID R2_SECRET_ACCESS_KEY R2_BUCKET; do
  [ -n "${!var:-}" ] || fail "$var is not set"
done

for cmd in curl age sha256sum aws python3; do
  command -v "$cmd" >/dev/null 2>&1 || fail "$cmd not found on PATH"
done

[[ "$AGE_PUBLIC_KEY" == age1* ]] || fail "AGE_PUBLIC_KEY must be an age public key (age1...)"
[[ "$SUPABASE_SERVICE_ROLE_KEY" != *'"'* && "$SUPABASE_SERVICE_ROLE_KEY" != *$'\n'* ]] \
  || fail "SUPABASE_SERVICE_ROLE_KEY contains unsupported characters"

STORAGE_URL="${SUPABASE_STORAGE_URL%/}"
case "$STORAGE_URL" in
  http://*|https://*) ;;
  *) fail "SUPABASE_STORAGE_URL must start with https:// or http://" ;;
esac

ENDPOINT="${R2_ENDPOINT:-https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com}"
INDEX_KEY="photos/state/index.json"
START_FOLDER="photos"
PAGE_SIZE=1000
STAMP="$(date -u +%Y%m%d-%H%M%S)"

umask 077
WORK="$(mktemp -d)"
cleanup() {
  rm -rf "$WORK"
  unset AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY SUPABASE_SERVICE_ROLE_KEY || true
}
trap cleanup EXIT

CURL_CONFIG="$WORK/curl.conf"
{
  printf 'header = "Authorization: Bearer %s"\n' "$SUPABASE_SERVICE_ROLE_KEY"
  printf 'header = "apikey: %s"\n' "$SUPABASE_SERVICE_ROLE_KEY"
} > "$CURL_CONFIG"

export AWS_ACCESS_KEY_ID="$R2_ACCESS_KEY_ID"
export AWS_SECRET_ACCESS_KEY="$R2_SECRET_ACCESS_KEY"
export AWS_DEFAULT_REGION="${AWS_DEFAULT_REGION:-auto}"

aws_r2() {
  aws --endpoint-url "$ENDPOINT" "$@"
}

OBJECTS_FILE="$WORK/objects.tsv"
: > "$OBJECTS_FILE"
PAGE_FILE="$WORK/list-page.json"
ROWS_FILE="$WORK/list-rows.tsv"
FOLDERS=("$START_FOLDER")

while [ "${#FOLDERS[@]}" -gt 0 ]; do
  folder="${FOLDERS[0]}"
  FOLDERS=("${FOLDERS[@]:1}")
  offset=0
  while :; do
    body="$(PREFIX="$folder" OFFSET="$offset" PAGE_SIZE="$PAGE_SIZE" python3 -c 'import json, os; print(json.dumps({"prefix": os.environ["PREFIX"], "limit": int(os.environ["PAGE_SIZE"]), "offset": int(os.environ["OFFSET"]), "sortBy": {"column": "name", "order": "asc"}}))')"

    curl --config "$CURL_CONFIG" --silent --show-error --fail-with-body \
      --header "Content-Type: application/json" --request POST --data "$body" \
      --output "$PAGE_FILE" "$STORAGE_URL/object/list/$SUPABASE_BUCKET" \
      || fail "Supabase Storage listing failed for '${folder}'"

    python3 - "$PAGE_FILE" "$folder" > "$ROWS_FILE" <<'PY'
import json
import sys

page_path, prefix = sys.argv[1], sys.argv[2]
try:
    with open(page_path, encoding="utf-8") as fh:
        data = json.load(fh)
except Exception:
    print("ERROR\tSupabase Storage returned invalid JSON")
    raise SystemExit(0)
if not isinstance(data, list):
    print("ERROR\tSupabase Storage listing was not an array")
    raise SystemExit(0)
for item in data:
    if not isinstance(item, dict):
        continue
    name = item.get("name") or ""
    if not name:
        continue
    # Supabase uses this marker for empty folders.
    if name == ".emptyFolderPlaceholder" and item.get("id") is not None:
        continue
    full = f"{prefix}/{name}" if prefix else name
    if item.get("id") is None:
        print(f"D\t{full}")
    else:
        meta = item.get("metadata") or {}
        size = meta.get("size", "") if isinstance(meta, dict) else ""
        updated = item.get("updated_at") or item.get("created_at") or item.get("id") or ""
        print(f"F\t{full}\t{updated}\t{size}")
PY

    [ -s "$ROWS_FILE" ] || break
    row_count="$(wc -l < "$ROWS_FILE")"

    while IFS=$'\t' read -r kind path updated size; do
      case "$kind" in
        ERROR)
          fail "Supabase Storage listing error: $path"
          ;;
        D)
          case "$path" in
            photos/*) ;;
            *) fail "unexpected folder outside photos/: $path" ;;
          esac
          [[ "$path" =~ ^[A-Za-z0-9/_.-]+$ ]] || fail "unsafe storage folder path: $path"
          [[ "$path" != *".."* ]] || fail "unsafe storage folder path: $path"
          FOLDERS+=("$path")
          ;;
        F)
          case "$path" in
            photos/*) ;;
            *) fail "unexpected file outside photos/: $path" ;;
          esac
          [[ "$path" =~ ^[A-Za-z0-9/_.-]+$ ]] || fail "unsafe storage file path: $path"
          [[ "$path" != *".."* ]] || fail "unsafe storage file path: $path"
          printf '%s\t%s\t%s\n' "$path" "$updated" "$size" >> "$OBJECTS_FILE"
          ;;
        *)
          fail "unexpected listing row type: $kind"
          ;;
      esac
    done < "$ROWS_FILE"

    if [ "$row_count" -lt "$PAGE_SIZE" ]; then
      break
    fi
    offset=$((offset + PAGE_SIZE))
  done
done

sort -t $'\t' -k1,1 "$OBJECTS_FILE" -o "$OBJECTS_FILE"

PREV_INDEX="$WORK/prev-index.json"
if aws_r2 s3api head-object --bucket "$R2_BUCKET" --key "$INDEX_KEY" >/dev/null 2>&1; then
  aws_r2 s3 cp "s3://$R2_BUCKET/$INDEX_KEY" "$PREV_INDEX" --only-show-errors \
    || fail "could not download the previous backup index"
else
  printf '{"version":1,"objects":{}}\n' > "$PREV_INDEX"
fi

PLAN_FILE="$WORK/plan.tsv"
NEW_INDEX="$WORK/new-index.json"
STAMP="$STAMP" python3 - "$OBJECTS_FILE" "$PREV_INDEX" "$NEW_INDEX" > "$PLAN_FILE" <<'PY'
import json
import os
import sys

objects_file, prev_file, new_file = sys.argv[1], sys.argv[2], sys.argv[3]

current = {}
try:
    with open(objects_file, encoding="utf-8") as fh:
        for line in fh:
            line = line.rstrip("\n")
            if not line:
                continue
            path, updated, size = line.split("\t")
            current[path] = {"updatedAt": updated, "size": size}
except Exception:
    print("ERROR\tcould not read the current object list")
    raise SystemExit(0)

try:
    with open(prev_file, encoding="utf-8") as fh:
        prev_doc = json.load(fh)
    prev = prev_doc.get("objects", {})
    if not isinstance(prev, dict):
        raise ValueError("objects is not an object")
except Exception:
    print("ERROR\tprevious backup index is invalid JSON")
    raise SystemExit(0)

if not current and prev:
    print(f"ERROR\tsource listing returned 0 photos while the backup index has {len(prev)}; refusing to trash every backup")
    raise SystemExit(0)

for path in sorted(current):
    cur = current[path]
    old = prev.get(path)
    if isinstance(old, dict) \
        and str(old.get("updatedAt", "")) == str(cur["updatedAt"]) \
        and str(old.get("size", "")) == str(cur["size"]):
        continue
    action = "REPLACE" if path in prev else "UPLOAD"
    print(f"{action}\t{path}")

for path in sorted(prev):
    if path not in current:
        print(f"DELETE\t{path}")

with open(new_file, "w", encoding="utf-8") as fh:
    json.dump(
        {"version": 1, "generatedAt": os.environ["STAMP"], "objects": current},
        fh,
        indent=2,
        sort_keys=True,
    )
    fh.write("\n")
PY

if grep -q '^ERROR' "$PLAN_FILE"; then
  fail "$(head -n 1 "$PLAN_FILE" | cut -f2)"
fi

backup_photo() {
  local path="$1"
  local rel="${path#photos/}"
  local raw="$WORK/photo.raw" enc="$WORK/photo.enc" sum="$WORK/photo.sum"
  local checksum_name

  checksum_name="$(basename "$rel").age"
  rm -f "$raw" "$enc" "$sum"

  curl --config "$CURL_CONFIG" --silent --show-error --fail-with-body \
    --output "$raw" "$STORAGE_URL/object/$SUPABASE_BUCKET/$path" \
    || fail "download failed: $path"
  [ -s "$raw" ] || fail "downloaded photo is empty: $path"

  age --encrypt --recipient "$AGE_PUBLIC_KEY" --output "$enc" "$raw" \
    || fail "age encryption failed: $path"
  rm -f "$raw"
  [ -s "$enc" ] || fail "encrypted backup is empty: $path"

  sha256sum "$enc" | awk -v name="$checksum_name" '{ print $1 "  " name }' > "$sum"
  [ -s "$sum" ] || fail "could not compute checksum: $path"

  aws_r2 s3 cp "$enc" "s3://$R2_BUCKET/photos/objects/$rel.age" --only-show-errors \
    || fail "upload failed: $path"
  aws_r2 s3 cp "$sum" "s3://$R2_BUCKET/photos/objects/$rel.age.sha256" --only-show-errors \
    || fail "checksum upload failed: $path"
}

copy_to_trash() {
  local path="$1"
  local rel="${path#photos/}"
  aws_r2 s3 cp "s3://$R2_BUCKET/photos/objects/$rel.age" \
    "s3://$R2_BUCKET/photos/trash/$STAMP/$rel.age" --only-show-errors \
    || fail "could not move the old backup to trash: $path"
  aws_r2 s3 cp "s3://$R2_BUCKET/photos/objects/$rel.age.sha256" \
    "s3://$R2_BUCKET/photos/trash/$STAMP/$rel.age.sha256" --only-show-errors \
    || fail "could not move the old checksum to trash: $path"
}

remove_active() {
  local path="$1"
  local rel="${path#photos/}"
  aws_r2 s3 rm "s3://$R2_BUCKET/photos/objects/$rel.age" --only-show-errors \
    || fail "could not remove the active backup: $path"
  aws_r2 s3 rm "s3://$R2_BUCKET/photos/objects/$rel.age.sha256" --only-show-errors \
    || fail "could not remove the active checksum: $path"
}

NEW_COUNT=0
REPLACE_COUNT=0
DELETE_COUNT=0

while IFS=$'\t' read -r action path; do
  [ -n "${action:-}" ] || continue
  case "$action" in
    UPLOAD)
      backup_photo "$path"
      NEW_COUNT=$((NEW_COUNT + 1))
      ;;
    REPLACE)
      copy_to_trash "$path"
      backup_photo "$path"
      REPLACE_COUNT=$((REPLACE_COUNT + 1))
      ;;
    DELETE)
      copy_to_trash "$path"
      remove_active "$path"
      DELETE_COUNT=$((DELETE_COUNT + 1))
      ;;
    *)
      fail "unexpected backup plan action: $action"
      ;;
  esac
done < "$PLAN_FILE"

aws_r2 s3 cp "$NEW_INDEX" "s3://$R2_BUCKET/$INDEX_KEY" \
  --content-type application/json --only-show-errors \
  || fail "could not upload the backup index"

TOTAL_COUNT="$(wc -l < "$OBJECTS_FILE")"
UNCHANGED_COUNT=$((TOTAL_COUNT - NEW_COUNT - REPLACE_COUNT))

echo "Photos scanned: $TOTAL_COUNT (new: $NEW_COUNT, updated: $REPLACE_COUNT, deleted: $DELETE_COUNT, unchanged: $UNCHANGED_COUNT)"
echo "Photos moved to trash: $((REPLACE_COUNT + DELETE_COUNT))"
echo "Backup index updated: s3://$R2_BUCKET/$INDEX_KEY"
