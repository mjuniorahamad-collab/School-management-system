#!/usr/bin/env bash
# Credential-free behavior tests for scripts/photos-backup-r2.sh and its GitHub
# Actions workflow. Supabase Storage, R2, age and date are local stubs.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
BACKUP="$ROOT/scripts/photos-backup-r2.sh"
WORKFLOW="$ROOT/.github/workflows/photos-backup.yml"
TMP="$(mktemp -d)"
FAKE_BIN="$TMP/bin"
FIXTURES="$TMP/fixtures"
CURL_FIXTURES="$TMP/fixtures"
FAKE_R2="$TMP/r2"
CURL_LOG="$TMP/curl.log"
AWS_LOG="$TMP/aws.log"
FAILURES=0

mkdir -p "$FAKE_BIN" "$FIXTURES/list" "$FAKE_R2"
: > "$CURL_LOG"
: > "$AWS_LOG"

fail() {
  echo "FAIL $1"
  FAILURES=$((FAILURES + 1))
}

pass() {
  echo "PASS $1"
}

cat > "$FAKE_BIN/curl" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
out=""
data=""
url=""
config=""
while [ "$#" -gt 0 ]; do
  case "$1" in
    --config) config="$2"; shift 2 ;;
    --output) out="$2"; shift 2 ;;
    --data) data="$2"; shift 2 ;;
    --header) shift 2 ;;
    --request) shift 2 ;;
    --silent|--show-error|--fail-with-body) shift ;;
    http://*|https://*) url="$1"; shift ;;
    *) shift ;;
  esac
done
[ -n "$config" ] && [ -f "$config" ] || { echo "curl stub: missing config" >&2; exit 2; }
case "$url" in
  */object/list/*)
    prefix="$(python3 -c 'import json, sys; print(json.loads(sys.argv[1])["prefix"])' "$data")"
    printf 'LIST %s\n' "$prefix" >> "$CURL_LOG"
    [ "${CURL_FAIL_LIST:-0}" = "1" ] && exit 22
    encoded="$(printf '%s' "$prefix" | sed 's#/#__#g')"
    fixture="$CURL_FIXTURES/list/${encoded}.json"
    [ -n "$out" ] || { echo "curl stub: missing output file" >&2; exit 2; }
    if [ -f "$fixture" ]; then
      cat "$fixture" > "$out"
    else
      printf '[]\n' > "$out"
    fi
    ;;
  */object/*)
    rest="${url#*/object/}"
    bucket="${rest%%/*}"
    path="${rest#*/}"
    printf 'DOWNLOAD %s\n' "$path" >> "$CURL_LOG"
    [ "${CURL_FAIL_DOWNLOAD:-0}" = "1" ] && exit 22
    [ -n "$out" ] || exit 2
    printf 'PHOTO-CONTENT:%s\n' "$path" > "$out"
    ;;
  *)
    echo "curl stub: unexpected URL: $url" >&2
    exit 22
    ;;
esac
EOF

# The aws stub is a Python script for reliable argument handling across
# s3api head-object, s3api list-objects-v2, s3 cp (local and server-side) and s3 rm.
cat > "$FAKE_BIN/aws" <<'EOF'
#!/usr/bin/env python3
import json
import os
import shutil
import sys

log_path = os.environ["AWS_LOG"]
with open(log_path, "a", encoding="utf-8") as fh:
    fh.write(" ".join(sys.argv[1:]) + "\n")

args = sys.argv[1:]
clean = []
i = 0
while i < len(args):
    if args[i] == "--endpoint-url":
        i += 2
    else:
        clean.append(args[i])
        i += 1

root = os.environ["FAKE_R2"]


def fail(msg):
    print("aws stub: " + msg, file=sys.stderr)
    sys.exit(2)


def s3_target(uri):
    if not uri.startswith("s3://"):
        fail("not an s3 uri: " + uri)
    rest = uri[len("s3://"):]
    if "/" not in rest:
        fail("missing key: " + uri)
    bucket, key = rest.split("/", 1)
    return bucket, key


if not clean:
    fail("no command")
if clean[0] == "s3api":
    if len(clean) < 2:
        fail("missing s3api command")
    if clean[1] == "list-objects-v2":
        bucket = ""
        prefix = ""
        token = ""
        rest = clean[2:]
        j = 0
        while j < len(rest):
            if rest[j] == "--bucket":
                bucket = rest[j + 1]
                j += 2
            elif rest[j] == "--prefix":
                prefix = rest[j + 1]
                j += 2
            elif rest[j] == "--continuation-token":
                token = rest[j + 1]
                j += 2
            else:
                j += 1
        if not bucket:
            fail("list-objects-v2 requires bucket")
        keys = []
        if not token:
            base = os.path.join(root, bucket)
            if os.path.isdir(base):
                for dirpath, _dirnames, filenames in os.walk(base):
                    for filename in filenames:
                        rel = os.path.relpath(os.path.join(dirpath, filename), base).replace(os.sep, "/")
                        if rel.startswith(prefix):
                            keys.append(rel)
        print(json.dumps({"Contents": [{"Key": key} for key in sorted(keys)], "IsTruncated": False}))
        sys.exit(0)
    if clean[1] != "head-object":
        fail("unsupported s3api command")
    bucket = ""
    key = ""
    rest = clean[2:]
    j = 0
    while j < len(rest):
        if rest[j] == "--bucket":
            bucket = rest[j + 1]
            j += 2
        elif rest[j] == "--key":
            key = rest[j + 1]
            j += 2
        else:
            j += 1
    if not bucket or not key:
        fail("head-object requires bucket and key")
    sys.exit(0 if os.path.isfile(os.path.join(root, bucket, key)) else 254)

if clean[0] != "s3":
    fail("unsupported service")
if len(clean) < 2:
    fail("missing s3 subcommand")
sub = clean[1]
rest = clean[2:]

if sub == "cp":
    positional = []
    j = 0
    while j < len(rest):
        if rest[j] == "--only-show-errors":
            j += 1
        elif rest[j] == "--content-type":
            j += 2
        elif rest[j].startswith("--"):
            j += 1
        else:
            positional.append(rest[j])
            j += 1
    if len(positional) != 2:
        fail("cp expects source and destination")
    src, dst = positional
    fail_key = os.environ.get("AWS_FAIL_KEY", "")
    if fail_key and fail_key in dst:
        sys.exit(1)
    if not dst.startswith("s3://"):
        if not src.startswith("s3://"):
            fail("local-to-local cp is not supported")
        src_bucket, src_key = s3_target(src)
        src_path = os.path.join(root, src_bucket, src_key)
        if not os.path.isfile(src_path):
            sys.exit(1)
        os.makedirs(os.path.dirname(dst) or ".", exist_ok=True)
        shutil.copyfile(src_path, dst)
        sys.exit(0)
    dst_bucket, dst_key = s3_target(dst)
    dst_path = os.path.join(root, dst_bucket, dst_key)
    os.makedirs(os.path.dirname(dst_path), exist_ok=True)
    if src.startswith("s3://"):
        src_bucket, src_key = s3_target(src)
        src_path = os.path.join(root, src_bucket, src_key)
        if not os.path.isfile(src_path):
            sys.exit(1)
        shutil.copyfile(src_path, dst_path)
    else:
        if not os.path.isfile(src):
            sys.exit(1)
        shutil.copyfile(src, dst_path)
    sys.exit(0)

if sub == "rm":
    positional = [a for a in rest if not a.startswith("--")]
    if len(positional) != 1:
        fail("rm expects one s3 uri")
    bucket, key = s3_target(positional[0])
    path = os.path.join(root, bucket, key)
    if os.path.exists(path):
        os.remove(path)
    sys.exit(0)

fail("unsupported s3 command: " + sub)
EOF

cat > "$FAKE_BIN/age" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
out=""
input=""
while [ "$#" -gt 0 ]; do
  case "$1" in
    --encrypt) shift ;;
    --recipient) shift 2 ;;
    --output) out="$2"; shift 2 ;;
    *) input="$1"; shift ;;
  esac
done
[ -n "$out" ] && [ -n "$input" ] || exit 2
[ "${AGE_FAIL:-0}" = "1" ] && exit 1
printf 'AGE-ENCRYPTED\n' > "$out"
sed 's/^/ENC:/' "$input" >> "$out"
EOF

cat > "$FAKE_BIN/date" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
if [ "$*" = "-u +%Y%m%d-%H%M%S" ]; then
  echo "${STUB_STAMP:-20261224-030000}"
  exit 0
fi
exit 2
EOF

chmod +x "$FAKE_BIN/"*

cleanup() {
  rm -rf "$TMP"
  unset SUPABASE_STORAGE_URL SUPABASE_SERVICE_ROLE_KEY SUPABASE_BUCKET \
    AGE_PUBLIC_KEY R2_ACCOUNT_ID R2_ACCESS_KEY_ID R2_SECRET_ACCESS_KEY \
    R2_BUCKET AWS_LOG CURL_LOG FAKE_R2 CURL_FIXTURES STUB_STAMP \
    AWS_FAIL_KEY CURL_FAIL_LIST CURL_FAIL_DOWNLOAD AGE_FAIL || true
}
trap cleanup EXIT

write_list() {
  local prefix="$1" json="$2"
  local name="${prefix//\//__}"
  mkdir -p "$FIXTURES/list"
  printf '%s\n' "$json" > "$FIXTURES/list/${name}.json"
}

set_initial_fixtures() {
  rm -rf "$FIXTURES"
  mkdir -p "$FIXTURES/list"
  write_list "photos" '[{"name":"school-1","id":null}]'
  write_list "photos/school-1" '[{"name":"students","id":null},{"name":"staff","id":null}]'
  write_list "photos/school-1/students" '[{"name":"student-a.jpg","id":"id-a","updated_at":"2026-12-01T00:00:00Z","metadata":{"size":101}},{"name":"student-b.jpg","id":"id-b","updated_at":"2026-12-01T00:00:00Z","metadata":{"size":102}},{"name":".emptyFolderPlaceholder","id":"ph","updated_at":"2026-12-01T00:00:00Z","metadata":{"size":0}}]'
  write_list "photos/school-1/staff" '[{"name":"staff-c.jpg","id":"id-c","updated_at":"2026-12-01T00:00:00Z","metadata":{"size":103}}]'
}

init_env() {
  export PATH="$FAKE_BIN:$PATH"
  export SUPABASE_STORAGE_URL='https://sb.example.test/storage/v1'
  export SUPABASE_SERVICE_ROLE_KEY='service-key-test-secret'
  export SUPABASE_BUCKET='sms-test-photos'
  export AGE_PUBLIC_KEY='age1testpublickey000000000000000000000000000000000000000000000'
  export R2_ACCOUNT_ID='acct-test'
  export R2_ACCESS_KEY_ID='access-key-test'
  export R2_SECRET_ACCESS_KEY='r2-secret-test'
  export R2_BUCKET='sms-test-backups'
  export AWS_LOG CURL_LOG FAKE_R2 CURL_FIXTURES
  unset AWS_FAIL_KEY CURL_FAIL_LIST CURL_FAIL_DOWNLOAD AGE_FAIL STUB_STAMP || true
  : > "$CURL_LOG"
  : > "$AWS_LOG"
}

reset_all() {
  rm -rf "$FAKE_R2"
  mkdir -p "$FAKE_R2"
  set_initial_fixtures
  init_env
}

reset_logs() {
  : > "$CURL_LOG"
  : > "$AWS_LOG"
}

run_backup() {
  set +e
  OUTPUT="$(STUB_STAMP="${STUB_STAMP:-20261224-030000}" bash "$BACKUP" 2>&1)"
  STATUS=$?
  set -e
}

verify_checksum() {
  local key="$1"
  local dir
  dir="$(mktemp -d)"
  cp "$FAKE_R2/$R2_BUCKET/$key" "$dir/$(basename "$key")"
  cp "$FAKE_R2/$R2_BUCKET/$key.sha256" "$dir/$(basename "$key").sha256"
  if (cd "$dir" && sha256sum -c "$(basename "$key").sha256" >/dev/null 2>&1); then
    rm -rf "$dir"
    return 0
  fi
  rm -rf "$dir"
  return 1
}

index_keys() {
  python3 - "$FAKE_R2/$R2_BUCKET/photos/state/index.json" <<'PY'
import json
import sys
with open(sys.argv[1], encoding="utf-8") as fh:
    print("\n".join(sorted(json.load(fh)["objects"].keys())))
PY
}

# 1. Initial run: full encrypted backup + index.
reset_all
STUB_STAMP='20261224-030000' run_backup
if [ "$STATUS" -eq 0 ] \
  && grep -q 'Photos scanned: 3 (new: 3, updated: 0, healed: 0, deleted: 0, unchanged: 0)' <<< "$OUTPUT" \
  && [ -f "$FAKE_R2/$R2_BUCKET/photos/state/index.json" ]; then
  pass "initial run uploads all photos and writes the backup index"
else
  fail "initial run uploads all photos and writes the backup index"
  echo "$OUTPUT"
fi

all_objects=true
for rel in school-1/students/student-a.jpg school-1/students/student-b.jpg school-1/staff/staff-c.jpg; do
  if [ ! -f "$FAKE_R2/$R2_BUCKET/photos/objects/$rel.age" ] \
    || [ ! -f "$FAKE_R2/$R2_BUCKET/photos/objects/$rel.age.sha256" ] \
    || ! verify_checksum "photos/objects/$rel.age"; then
    all_objects=false
  fi
done
if [ "$all_objects" = true ] \
  && ! find "$FAKE_R2" -name '*Placeholder*' | grep -q .; then
  pass "encrypted photos and matching checksums are stored; placeholders are skipped"
else
  fail "encrypted photos and matching checksums are stored; placeholders are skipped"
fi

if head -n 1 "$FAKE_R2/$R2_BUCKET/photos/objects/school-1/students/student-a.jpg.age" | grep -qx 'AGE-ENCRYPTED' \
  && grep -q '^ENC:PHOTO-CONTENT:photos/school-1/students/student-a.jpg$' "$FAKE_R2/$R2_BUCKET/photos/objects/school-1/students/student-a.jpg.age" \
  && ! grep -q '^PHOTO-CONTENT:' "$FAKE_R2/$R2_BUCKET/photos/objects/school-1/students/student-a.jpg.age"; then
  pass "uploaded photos contain only encrypted content"
else
  fail "uploaded photos contain only encrypted content"
fi

if [ "$(grep -c '^DOWNLOAD ' "$CURL_LOG")" -eq 3 ] \
  && [ "$(index_keys)" = $'photos/school-1/staff/staff-c.jpg\nphotos/school-1/students/student-a.jpg\nphotos/school-1/students/student-b.jpg' ]; then
  pass "initial index contains exactly the three source photos"
else
  fail "initial index contains exactly the three source photos"
  index_keys
fi

if ! grep -Eq 'service-key-test-secret|access-key-test|r2-secret-test' <<< "$OUTPUT" \
  && ! grep -Eq 'service-key-test-secret|access-key-test|r2-secret-test' "$AWS_LOG" "$CURL_LOG"; then
  pass "output and provider arguments do not leak secrets"
else
  fail "output and provider arguments do not leak secrets"
fi

# 2. Second run with no source changes: no downloads, no object uploads.
reset_logs
STUB_STAMP='20261225-030000' run_backup
if [ "$STATUS" -eq 0 ] \
  && grep -q 'Photos scanned: 3 (new: 0, updated: 0, healed: 0, deleted: 0, unchanged: 3)' <<< "$OUTPUT" \
  && [ "$(grep -c '^DOWNLOAD ' "$CURL_LOG")" -eq 0 ] \
  && ! grep -q 's3 cp .*photos/objects/' "$AWS_LOG"; then
  pass "unchanged run downloads and uploads no photos"
else
  fail "unchanged run downloads and uploads no photos"
  echo "$OUTPUT"
  cat "$CURL_LOG"
  cat "$AWS_LOG"
fi

# 3. Empty listing is refused when a previous index has photos.
ORIGINAL_STUDENTS_FIXTURE="$(cat "$FIXTURES/list/photos__school-1__students.json")"
write_list "photos" '[]'
reset_logs
INDEX_HASH_BEFORE="$(sha256sum "$FAKE_R2/$R2_BUCKET/photos/state/index.json" | cut -d' ' -f1)"
STUB_STAMP='20261225-040000' run_backup
if [ "$STATUS" -eq 1 ] \
  && grep -q 'refusing to trash every backup' <<< "$OUTPUT" \
  && [ "$(sha256sum "$FAKE_R2/$R2_BUCKET/photos/state/index.json" | cut -d' ' -f1)" = "$INDEX_HASH_BEFORE" ]; then
  pass "empty source listing is refused without changing the index"
else
  fail "empty source listing is refused without changing the index"
  echo "$OUTPUT"
fi
write_list "photos" '[{"name":"school-1","id":null}]'
printf '%s\n' "$ORIGINAL_STUDENTS_FIXTURE" > "$FIXTURES/list/photos__school-1__students.json"

# 4. Third run: one new, one updated, one deleted, one unchanged.
write_list "photos/school-1/students" '[{"name":"student-a.jpg","id":"id-a","updated_at":"2026-12-20T00:00:00Z","metadata":{"size":111}},{"name":"student-d.jpg","id":"id-d","updated_at":"2026-12-20T00:00:00Z","metadata":{"size":104}}]'
reset_logs
STUB_STAMP='20261226-030000' run_backup
if [ "$STATUS" -eq 0 ] \
  && grep -q 'Photos scanned: 3 (new: 1, updated: 1, healed: 0, deleted: 1, unchanged: 1)' <<< "$OUTPUT"; then
  pass "incremental run reports one new, one updated, one deleted and one unchanged"
else
  fail "incremental run reports one new, one updated, one deleted and one unchanged"
  echo "$OUTPUT"
fi

if grep -qx 'DOWNLOAD photos/school-1/students/student-a.jpg' "$CURL_LOG" \
  && grep -qx 'DOWNLOAD photos/school-1/students/student-d.jpg' "$CURL_LOG" \
  && ! grep -qx 'DOWNLOAD photos/school-1/students/student-b.jpg' "$CURL_LOG" \
  && ! grep -qx 'DOWNLOAD photos/school-1/staff/staff-c.jpg' "$CURL_LOG"; then
  pass "incremental run downloads only new and changed photos"
else
  fail "incremental run downloads only new and changed photos"
  cat "$CURL_LOG"
fi

if [ -f "$FAKE_R2/$R2_BUCKET/photos/objects/school-1/students/student-a.jpg.age" ] \
  && [ -f "$FAKE_R2/$R2_BUCKET/photos/objects/school-1/students/student-d.jpg.age" ] \
  && [ -f "$FAKE_R2/$R2_BUCKET/photos/objects/school-1/staff/staff-c.jpg.age" ] \
  && [ ! -f "$FAKE_R2/$R2_BUCKET/photos/objects/school-1/students/student-b.jpg.age" ] \
  && verify_checksum "photos/objects/school-1/students/student-d.jpg.age"; then
  pass "active backup keeps unchanged and new photos, removes the deleted one"
else
  fail "active backup keeps unchanged and new photos, removes the deleted one"
fi

if [ -f "$FAKE_R2/$R2_BUCKET/photos/trash/20261226-030000/school-1/students/student-a.jpg.age" ] \
  && [ -f "$FAKE_R2/$R2_BUCKET/photos/trash/20261226-030000/school-1/students/student-a.jpg.age.sha256" ] \
  && [ -f "$FAKE_R2/$R2_BUCKET/photos/trash/20261226-030000/school-1/students/student-b.jpg.age" ] \
  && [ -f "$FAKE_R2/$R2_BUCKET/photos/trash/20261226-030000/school-1/students/student-b.jpg.age.sha256" ] \
  && [ ! -e "$FAKE_R2/$R2_BUCKET/photos/trash/20261226-030000/school-1/staff/staff-c.jpg.age" ]; then
  pass "replaced and deleted versions are copied to trash with checksums"
else
  fail "replaced and deleted versions are copied to trash with checksums"
  find "$FAKE_R2/$R2_BUCKET/photos" -type f | sort
fi

if [ "$(index_keys)" = $'photos/school-1/staff/staff-c.jpg\nphotos/school-1/students/student-a.jpg\nphotos/school-1/students/student-d.jpg' ]; then
  pass "backup index reflects the current source list"
else
  fail "backup index reflects the current source list"
  index_keys
fi

# 4b. Missing R2 active copies/checksums are detected and healed.
rm -f "$FAKE_R2/$R2_BUCKET/photos/objects/school-1/staff/staff-c.jpg.age"
rm -f "$FAKE_R2/$R2_BUCKET/photos/objects/school-1/students/student-d.jpg.age.sha256"
reset_logs
STUB_STAMP='20261226-040000' run_backup
if [ "$STATUS" -eq 0 ] \
  && grep -q 'Photos scanned: 3 (new: 0, updated: 0, healed: 2, deleted: 0, unchanged: 1)' <<< "$OUTPUT" \
  && grep -qx 'DOWNLOAD photos/school-1/staff/staff-c.jpg' "$CURL_LOG" \
  && grep -qx 'DOWNLOAD photos/school-1/students/student-d.jpg' "$CURL_LOG" \
  && ! grep -qx 'DOWNLOAD photos/school-1/students/student-a.jpg' "$CURL_LOG" \
  && ! grep -q 's3 cp .*photos/trash/20261226-040000/' "$AWS_LOG" \
  && [ -f "$FAKE_R2/$R2_BUCKET/photos/objects/school-1/staff/staff-c.jpg.age" ] \
  && [ -f "$FAKE_R2/$R2_BUCKET/photos/objects/school-1/staff/staff-c.jpg.age.sha256" ] \
  && verify_checksum "photos/objects/school-1/students/student-d.jpg.age" \
  && verify_checksum "photos/objects/school-1/staff/staff-c.jpg.age"; then
  pass "missing R2 active objects are detected and healed without trash"
else
  fail "missing R2 active objects are detected and healed without trash"
  echo "$OUTPUT"
  cat "$CURL_LOG"
  cat "$AWS_LOG"
fi

# 5. A failed upload leaves the previous index untouched; rerun succeeds.
write_list "photos/school-1/students" '[{"name":"student-a.jpg","id":"id-a","updated_at":"2026-12-20T00:00:00Z","metadata":{"size":111}},{"name":"student-d.jpg","id":"id-d","updated_at":"2026-12-20T00:00:00Z","metadata":{"size":104}},{"name":"student-e.jpg","id":"id-e","updated_at":"2026-12-27T00:00:00Z","metadata":{"size":105}}]'
reset_logs
INDEX_HASH_BEFORE="$(sha256sum "$FAKE_R2/$R2_BUCKET/photos/state/index.json" | cut -d' ' -f1)"
AWS_FAIL_KEY='student-e.jpg.age' STUB_STAMP='20261227-030000' run_backup
if [ "$STATUS" -eq 1 ] \
  && grep -q 'upload failed: photos/school-1/students/student-e.jpg' <<< "$OUTPUT" \
  && [ "$(sha256sum "$FAKE_R2/$R2_BUCKET/photos/state/index.json" | cut -d' ' -f1)" = "$INDEX_HASH_BEFORE" ] \
  && [ ! -f "$FAKE_R2/$R2_BUCKET/photos/objects/school-1/students/student-e.jpg.age" ]; then
  pass "failed upload stops the run and leaves the previous index unchanged"
else
  fail "failed upload stops the run and leaves the previous index unchanged"
  echo "$OUTPUT"
fi

unset AWS_FAIL_KEY
reset_logs
STUB_STAMP='20261227-030001' run_backup
if [ "$STATUS" -eq 0 ] \
  && grep -q 'Photos scanned: 4 (new: 1, updated: 0, healed: 0, deleted: 0, unchanged: 3)' <<< "$OUTPUT" \
  && [ -f "$FAKE_R2/$R2_BUCKET/photos/objects/school-1/students/student-e.jpg.age" ]; then
  pass "rerun after a failed upload backs up the missing photo"
else
  fail "rerun after a failed upload backs up the missing photo"
  echo "$OUTPUT"
fi

# 6. Validation and failure paths.
init_env
unset R2_BUCKET
run_backup
if [ "$STATUS" -eq 1 ] && grep -q 'R2_BUCKET is not set' <<< "$OUTPUT"; then
  pass "missing required environment variable is rejected"
else
  fail "missing required environment variable is rejected"
fi

init_env
export AGE_PUBLIC_KEY='not-an-age-key'
run_backup
if [ "$STATUS" -eq 1 ] && grep -q 'must be an age public key' <<< "$OUTPUT"; then
  pass "invalid age public key is rejected"
else
  fail "invalid age public key is rejected"
fi

reset_all
CURL_FAIL_LIST=1 run_backup
if [ "$STATUS" -eq 1 ] && grep -q 'Supabase Storage listing failed' <<< "$OUTPUT"; then
  pass "storage listing failure stops the backup"
else
  fail "storage listing failure stops the backup"
fi

reset_all
CURL_FAIL_DOWNLOAD=1 run_backup
if [ "$STATUS" -eq 1 ] \
  && grep -q 'download failed: photos/school-1/' <<< "$OUTPUT" \
  && [ ! -f "$FAKE_R2/$R2_BUCKET/photos/state/index.json" ]; then
  pass "photo download failure stops the backup before the index is written"
else
  fail "photo download failure stops the backup before the index is written"
  echo "$OUTPUT"
fi

reset_all
AGE_FAIL=1 run_backup
if [ "$STATUS" -eq 1 ] && grep -q 'age encryption failed' <<< "$OUTPUT"; then
  pass "encryption failure stops the backup"
else
  fail "encryption failure stops the backup"
fi

# 7. Workflow checks (credential-free static assertions).
if grep -Fq 'cron: "0 22 * * 0"' "$WORKFLOW" \
  && grep -Fq 'workflow_dispatch:' "$WORKFLOW" \
  && grep -Fq 'concurrency:' "$WORKFLOW" \
  && grep -Fq 'cancel-in-progress: false' "$WORKFLOW" \
  && grep -Fq 'contents: read' "$WORKFLOW" \
  && grep -Fq 'bash scripts/photos-backup-r2.sh' "$WORKFLOW" \
  && ! grep -Eq '^  (push|pull_request):' "$WORKFLOW"; then
  pass "photo backup workflow has weekly schedule, manual trigger and concurrency guard"
else
  fail "photo backup workflow has weekly schedule, manual trigger and concurrency guard"
fi

missing_secret=0
for secret_name in SUPABASE_STORAGE_URL SUPABASE_SERVICE_ROLE_KEY SUPABASE_BUCKET AGE_PUBLIC_KEY R2_ACCOUNT_ID R2_ACCESS_KEY_ID R2_SECRET_ACCESS_KEY R2_BUCKET; do
  if ! grep -Fq "secrets.$secret_name" "$WORKFLOW"; then
    fail "photo backup workflow references secret $secret_name"
    missing_secret=1
  fi
done
if [ "$missing_secret" -eq 0 ]; then
  pass "photo backup workflow references only named repository secrets"
fi

if [ "$FAILURES" -ne 0 ]; then
  echo "$FAILURES photos-backup-r2 behavior test(s) failed" >&2
  exit 1
fi
echo "All photos-backup-r2 behavior tests passed"
