#!/usr/bin/env bash
# Credential-free behavior tests for scripts/db-restore-test-r2.sh and its
# GitHub Actions workflow. R2, age, pg_restore and psql are local stubs.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
RESTORE_TEST="$ROOT/scripts/db-restore-test-r2.sh"
WORKFLOW="$ROOT/.github/workflows/db-restore-test.yml"
TMP="$(mktemp -d)"
FAKE_BIN="$TMP/bin"
FAKE_R2="$TMP/r2"
AWS_LOG="$TMP/aws.log"
AGE_LOG="$TMP/age.log"
PG_RESTORE_ARGS_LOG="$TMP/pg-restore-args.log"
PG_RESTORE_CONTENT_LOG="$TMP/pg-restore-content.log"
PG_RESTORE_PASSWORD_LOG="$TMP/pg-restore-password.log"
PSQL_LOG="$TMP/psql.log"
FAILURES=0

mkdir -p "$FAKE_BIN" "$FAKE_R2"
: > "$AWS_LOG"
: > "$AGE_LOG"
: > "$PG_RESTORE_ARGS_LOG"
: > "$PG_RESTORE_CONTENT_LOG"
: > "$PG_RESTORE_PASSWORD_LOG"
: > "$PSQL_LOG"

pass() {
  echo "PASS $1"
}

fail() {
  echo "FAIL $1"
  FAILURES=$((FAILURES + 1))
}

cat > "$FAKE_BIN/aws" <<'EOF'
#!/usr/bin/env python3
import json
import os
import shutil
import sys

with open(os.environ["AWS_LOG"], "a", encoding="utf-8") as fh:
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
if clean[0] == "s3api" and len(clean) > 1 and clean[1] == "list-objects-v2":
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

if clean[0] != "s3" or len(clean) < 2 or clean[1] != "cp":
    fail("unsupported command")
rest = clean[2:]
positional = [a for a in rest if not a.startswith("--")]
if len(positional) != 2:
    fail("cp expects source and destination")
src, dst = positional
if not src.startswith("s3://") or dst.startswith("s3://"):
    fail("only s3-to-local downloads are supported")
bucket, key = s3_target(src)
src_path = os.path.join(root, bucket, key)
if not os.path.isfile(src_path):
    sys.exit(1)
os.makedirs(os.path.dirname(dst) or ".", exist_ok=True)
shutil.copyfile(src_path, dst)
sys.exit(0)
EOF

cat > "$FAKE_BIN/age" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
out=""
identity=""
input=""
while [ "$#" -gt 0 ]; do
  case "$1" in
    --decrypt) shift ;;
    --identity) identity="$2"; shift 2 ;;
    --output) out="$2"; shift 2 ;;
    *) input="$1"; shift ;;
  esac
done
[ -n "$out" ] && [ -n "$identity" ] && [ -n "$input" ] || exit 2
grep -q '^AGE-SECRET-KEY-1' "$identity" || exit 2
printf '%s\n' "$identity" >> "$AGE_LOG"
[ "${AGE_FAIL:-0}" = "1" ] && exit 1
[ -f "$input" ] || exit 2
sed -n 's/^ENC://p' "$input" > "$out"
EOF

cat > "$FAKE_BIN/pg_restore" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
printf '%s\n' "$@" > "$PG_RESTORE_ARGS_LOG"
printf '%s' "${PGPASSWORD:-}" > "$PG_RESTORE_PASSWORD_LOG"
dump="${!#}"
[ -f "$dump" ] && cp "$dump" "$PG_RESTORE_CONTENT_LOG"
[ "${PG_RESTORE_FAIL:-0}" = "1" ] && exit 1
exit 0
EOF

cat > "$FAKE_BIN/psql" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
sql=""
while [ "$#" -gt 0 ]; do
  case "$1" in
    --command) sql="$2"; shift 2 ;;
    *) shift ;;
  esac
done
printf '%s\n' "$sql" >> "$PSQL_LOG"
case "$sql" in
  *'"School"'*) echo "${PSQL_SCHOOL_COUNT:-2}" ;;
  *'"User"'*) echo "${PSQL_USER_COUNT:-5}" ;;
  *'"Student"'*) echo "${PSQL_STUDENT_COUNT:-42}" ;;
  *'"FeeInvoice"'*) echo "${PSQL_FEEINVOICE_COUNT:-7}" ;;
  *'_prisma_migrations'*) echo "${PSQL_MIGRATION_COUNT:-50}" ;;
  *) exit 2 ;;
esac
EOF

chmod +x "$FAKE_BIN/"*

cleanup() {
  rm -rf "$TMP"
  unset AGE_PRIVATE_KEY R2_ACCOUNT_ID R2_ACCESS_KEY_ID R2_SECRET_ACCESS_KEY \
    R2_BUCKET RESTORE_DATABASE_URL AWS_LOG AGE_LOG PG_RESTORE_ARGS_LOG \
    PG_RESTORE_CONTENT_LOG PG_RESTORE_PASSWORD_LOG PSQL_LOG FAKE_R2 \
    PSQL_SCHOOL_COUNT PSQL_USER_COUNT PSQL_STUDENT_COUNT PSQL_FEEINVOICE_COUNT \
    PSQL_MIGRATION_COUNT AGE_FAIL PG_RESTORE_FAIL R2_BACKUP_PREFIX || true
}
trap cleanup EXIT

set_backups() {
  rm -rf "$FAKE_R2"
  mkdir -p "$FAKE_R2/$R2_BUCKET/db"
  local old="school-management-school-20261201-210000.dump.age"
  local new="school-management-school-20261224-210000.dump.age"
  printf 'AGE-ENCRYPTED\nENC:DUMP-OLD\n' > "$FAKE_R2/$R2_BUCKET/db/$old"
  printf 'AGE-ENCRYPTED\nENC:DUMP-NEW\n' > "$FAKE_R2/$R2_BUCKET/db/$new"
  (cd "$FAKE_R2/$R2_BUCKET/db" && sha256sum "$old" > "$old.sha256" && sha256sum "$new" > "$new.sha256")
}

reset_logs() {
  : > "$AWS_LOG"
  : > "$AGE_LOG"
  : > "$PG_RESTORE_ARGS_LOG"
  : > "$PG_RESTORE_CONTENT_LOG"
  : > "$PG_RESTORE_PASSWORD_LOG"
  : > "$PSQL_LOG"
}

init_env() {
  export PATH="$FAKE_BIN:$PATH"
  export AGE_PRIVATE_KEY='AGE-SECRET-KEY-1TESTPRIVATEKEY000000000000000000000000000000000000000000000'
  export R2_ACCOUNT_ID='acct-test'
  export R2_ACCESS_KEY_ID='access-key-test'
  export R2_SECRET_ACCESS_KEY='r2-secret-test'
  export R2_BUCKET='sms-test-backups'
  export RESTORE_DATABASE_URL='postgresql://restore_test:secret%40pass@127.0.0.1:5432/school_management_restore_test?sslmode=disable'
  export AWS_LOG AGE_LOG PG_RESTORE_ARGS_LOG PG_RESTORE_CONTENT_LOG \
    PG_RESTORE_PASSWORD_LOG PSQL_LOG FAKE_R2
  unset PSQL_SCHOOL_COUNT PSQL_USER_COUNT PSQL_STUDENT_COUNT PSQL_FEEINVOICE_COUNT \
    PSQL_MIGRATION_COUNT AGE_FAIL PG_RESTORE_FAIL R2_BACKUP_PREFIX || true
  set_backups
  reset_logs
}

run_restore_test() {
  set +e
  OUTPUT="$(bash "$RESTORE_TEST" 2>&1)"
  STATUS=$?
  set -e
}

# 1. Latest backup is selected, verified, decrypted and restored.
init_env
run_restore_test
if [ "$STATUS" -eq 0 ] \
  && grep -q 'Restore test passed for db/school-management-school-20261224-210000.dump.age' <<< "$OUTPUT" \
  && grep -q 'Restored rows: School=2 User=5 Student=42 FeeInvoice=7 migrations=50' <<< "$OUTPUT"; then
  pass "latest backup is restored and verified"
else
  fail "latest backup is restored and verified"
  echo "$OUTPUT"
fi

if [ "$(cat "$PG_RESTORE_CONTENT_LOG")" = $'DUMP-NEW' ] \
  && grep -qx -- 'school_management_restore_test' "$PG_RESTORE_ARGS_LOG" \
  && grep -qx -- '127.0.0.1' "$PG_RESTORE_ARGS_LOG" \
  && grep -qx -- '--single-transaction' "$PG_RESTORE_ARGS_LOG" \
  && grep -qx -- '--exit-on-error' "$PG_RESTORE_ARGS_LOG" \
  && [ "$(cat "$PG_RESTORE_PASSWORD_LOG")" = "secret@pass" ] \
  && ! grep -q 'secret' "$PG_RESTORE_ARGS_LOG"; then
  pass "pg_restore receives the newer decrypted dump and never the password in arguments"
else
  fail "pg_restore receives the newer decrypted dump and never the password in arguments"
  cat "$PG_RESTORE_ARGS_LOG"
fi

if [ "$(wc -l < "$PSQL_LOG")" -eq 5 ] \
  && ! grep -Eq 'AGE-SECRET-KEY-1|access-key-test|r2-secret-test|secret@pass|secret%40pass' <<< "$OUTPUT" \
  && ! grep -Eq 'AGE-SECRET-KEY-1|access-key-test|r2-secret-test|secret@pass|secret%40pass' "$AWS_LOG" "$AGE_LOG" "$PSQL_LOG"; then
  pass "all verification queries run and secrets are not leaked"
else
  fail "all verification queries run and secrets are not leaked"
fi

# 2. Checksum mismatch stops before decryption/restore.
reset_logs
printf '0000000000000000000000000000000000000000000000000000000000000000  school-management-school-20261224-210000.dump.age\n' \
  > "$FAKE_R2/$R2_BUCKET/db/school-management-school-20261224-210000.dump.age.sha256"
run_restore_test
if [ "$STATUS" -eq 1 ] \
  && grep -q 'checksum verification failed' <<< "$OUTPUT" \
  && [ ! -s "$AGE_LOG" ] && [ ! -s "$PG_RESTORE_ARGS_LOG" ]; then
  pass "checksum mismatch stops before decryption and restore"
else
  fail "checksum mismatch stops before decryption and restore"
  echo "$OUTPUT"
fi

# 3. Decryption failure stops before restore.
init_env
AGE_FAIL=1 run_restore_test
if [ "$STATUS" -eq 1 ] \
  && grep -q 'age decryption failed' <<< "$OUTPUT" \
  && [ ! -s "$PG_RESTORE_ARGS_LOG" ]; then
  pass "decryption failure stops before restore"
else
  fail "decryption failure stops before restore"
  echo "$OUTPUT"
fi

# 4. Unsafe targets are refused before any backup download.
init_env
RESTORE_DATABASE_URL='postgresql://u:p@db.example.com:5432/prod' run_restore_test
if [ "$STATUS" -eq 1 ] \
  && grep -q 'must point to a loopback database' <<< "$OUTPUT" \
  && [ ! -s "$AWS_LOG" ]; then
  pass "remote database target is refused before download"
else
  fail "remote database target is refused before download"
  echo "$OUTPUT"
fi

init_env
RESTORE_DATABASE_URL='postgresql://u:p@127.0.0.1:5432/production' run_restore_test
if [ "$STATUS" -eq 1 ] \
  && grep -q "database name must contain 'test' or 'restore'" <<< "$OUTPUT" \
  && [ ! -s "$AWS_LOG" ]; then
  pass "non-test loopback database name is refused before download"
else
  fail "non-test loopback database name is refused before download"
  echo "$OUTPUT"
fi

# 5. Restore failure and failed data checks fail the job.
init_env
PG_RESTORE_FAIL=1 run_restore_test
if [ "$STATUS" -eq 1 ] && grep -q 'pg_restore failed' <<< "$OUTPUT"; then
  pass "pg_restore failure fails the test"
else
  fail "pg_restore failure fails the test"
  echo "$OUTPUT"
fi

init_env
PSQL_SCHOOL_COUNT=0 run_restore_test
if [ "$STATUS" -eq 1 ] && grep -q 'restored database has no School rows' <<< "$OUTPUT"; then
  pass "empty School table fails the test"
else
  fail "empty School table fails the test"
  echo "$OUTPUT"
fi

# 6. Missing environment variable is rejected.
init_env
unset AGE_PRIVATE_KEY
run_restore_test
if [ "$STATUS" -eq 1 ] && grep -q 'AGE_PRIVATE_KEY is not set' <<< "$OUTPUT"; then
  pass "missing required environment variable is rejected"
else
  fail "missing required environment variable is rejected"
fi

# 7. Workflow checks (credential-free static assertions).
if grep -Fq 'cron: "0 23 1 * *"' "$WORKFLOW" \
  && grep -Fq 'workflow_dispatch:' "$WORKFLOW" \
  && grep -Fq 'concurrency:' "$WORKFLOW" \
  && grep -Fq 'cancel-in-progress: false' "$WORKFLOW" \
  && grep -Fq 'contents: read' "$WORKFLOW" \
  && grep -Fq 'bash scripts/db-restore-test-r2.sh' "$WORKFLOW" \
  && grep -Fq 'postgres:17-alpine' "$WORKFLOW" \
  && grep -Fq 'postgresql://restore_test:restore_test@127.0.0.1:5432/school_management_restore_test' "$WORKFLOW" \
  && ! grep -Fq 'PRODUCTION_DATABASE_URL' "$WORKFLOW" \
  && ! grep -Eq '^  (push|pull_request):' "$WORKFLOW"; then
  pass "restore test workflow uses a temporary loopback database and has a monthly schedule"
else
  fail "restore test workflow uses a temporary loopback database and has a monthly schedule"
fi

missing_secret=0
for secret_name in AGE_PRIVATE_KEY R2_ACCOUNT_ID R2_ACCESS_KEY_ID R2_SECRET_ACCESS_KEY R2_BUCKET; do
  if ! grep -Fq "secrets.$secret_name" "$WORKFLOW"; then
    fail "restore test workflow references secret $secret_name"
    missing_secret=1
  fi
done
if [ "$missing_secret" -eq 0 ]; then
  pass "restore test workflow references only named repository secrets"
fi

if [ "$FAILURES" -ne 0 ]; then
  echo "$FAILURES db-restore-test-r2 behavior test(s) failed" >&2
  exit 1
fi
echo "All db-restore-test-r2 behavior tests passed"
