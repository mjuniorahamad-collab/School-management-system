#!/usr/bin/env bash
# Credential-free behavior tests for scripts/db-backup-r2.sh and its GitHub
# Actions workflow. All external tools (pg_dump, age, aws, date) are stubs.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
BACKUP="$ROOT/scripts/db-backup-r2.sh"
WORKFLOW="$ROOT/.github/workflows/db-backup.yml"
TMP="$(mktemp -d)"
FAKE_BIN="$TMP/bin"
CAPTURE="$TMP/capture"
AWS_LOG="$TMP/aws.log"
PG_ARGS_LOG="$TMP/pg-args.log"
PG_PASSWORD_LOG="$TMP/pg-password.log"
PG_SSLMODE_LOG="$TMP/pg-sslmode.log"
PG_OUT_PATH_LOG="$TMP/pg-out-path.log"
FAILURES=0

mkdir -p "$FAKE_BIN" "$CAPTURE"

fail() {
  echo "FAIL $1"
  FAILURES=$((FAILURES + 1))
}

pass() {
  echo "PASS $1"
}

cat > "$FAKE_BIN/pg_dump" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
printf '%s\n' "$@" > "$PG_ARGS_LOG"
out=""
while [ "$#" -gt 0 ]; do
  if [ "$1" = "--file" ]; then
    out="$2"
    shift 2
  else
    shift
  fi
done
[ -n "$out" ] || exit 2
[ "${PG_FAIL:-0}" = "1" ] && exit 1
printf 'PGDMP-PLAINTEXT-SECRET\nline2\n' > "$out"
printf '%s' "${PGPASSWORD:-}" > "$PG_PASSWORD_LOG"
printf '%s' "${PGSSLMODE:-}" > "$PG_SSLMODE_LOG"
printf '%s' "$out" > "$PG_OUT_PATH_LOG"
EOF

cat > "$FAKE_BIN/age" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
out=""
input=""
while [ "$#" -gt 0 ]; do
  case "$1" in
    --output) out="$2"; shift 2 ;;
    --recipient) shift 2 ;;
    --encrypt) shift ;;
    *) input="$1"; shift ;;
  esac
done
[ -n "$out" ] && [ -n "$input" ] || exit 2
[ "${AGE_FAIL:-0}" = "1" ] && exit 1
printf 'AGE-ENCRYPTED\n' > "$out"
sed 's/^/ENC:/' "$input" >> "$out"
EOF

cat > "$FAKE_BIN/aws" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
printf '%s\n' "$*" >> "$AWS_LOG"
[ "${AWS_FAIL:-0}" = "1" ] && exit 1
prev=""
for arg in "$@"; do
  if [ "$prev" = "cp" ] && [ "${arg#s3://}" = "$arg" ]; then
    src="$arg"
  fi
  prev="$arg"
done
# Copy uploaded local files into CAPTURE by destination basename so the test can
# verify the checksum and encrypted content.
for ((i = 1; i <= $#; i++)); do
  if [ "${!i}" = "cp" ]; then
    src_idx=$((i + 1))
    dst_idx=$((i + 2))
    src="${!src_idx}"
    dst="${!dst_idx}"
    if [[ "$src" != s3://* ]]; then
      cp "$src" "$CAPTURE/$(basename "$dst")"
    fi
    break
  fi
done
EOF

cat > "$FAKE_BIN/date" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
case "$*" in
  *"+%Y%m%d-%H%M%S"*) echo "${STUB_STAMP:-20261224-020000}" ;;
  *"+%u"*) echo "${STUB_DOW:-1}" ;;
  *"+%d"*) echo "${STUB_DOM:-24}" ;;
  *) exit 2 ;;
esac
EOF

chmod +x "$FAKE_BIN/"*

cleanup() {
  rm -rf "$TMP"
  unset DATABASE_URL AGE_PUBLIC_KEY R2_ACCOUNT_ID R2_ACCESS_KEY_ID \
    R2_SECRET_ACCESS_KEY R2_BUCKET R2_BACKUP_PREFIX AWS_LOG PG_ARGS_LOG \
    PG_PASSWORD_LOG PG_SSLMODE_LOG PG_OUT_PATH_LOG PG_FAIL AGE_FAIL AWS_FAIL \
    STUB_STAMP STUB_DOW STUB_DOM || true
}
trap cleanup EXIT

reset_case() {
  : > "$AWS_LOG"
  : > "$PG_ARGS_LOG"
  : > "$PG_PASSWORD_LOG"
  : > "$PG_SSLMODE_LOG"
  : > "$PG_OUT_PATH_LOG"
  rm -rf "$CAPTURE"
  mkdir -p "$CAPTURE"
  export PATH="$FAKE_BIN:$PATH"
  export DATABASE_URL='postgresql://school:secret%40pass@db.example.test:6543/school_db?sslmode=require'
  export AGE_PUBLIC_KEY='age1testpublickey000000000000000000000000000000000000000000000'
  export R2_ACCOUNT_ID='acct-test'
  export R2_ACCESS_KEY_ID='access-key-test'
  export R2_SECRET_ACCESS_KEY='r2-secret-test'
  export R2_BUCKET='sms-test-backups'
  export AWS_LOG PG_ARGS_LOG PG_PASSWORD_LOG PG_SSLMODE_LOG PG_OUT_PATH_LOG CAPTURE
  unset R2_BACKUP_PREFIX R2_ENDPOINT PG_FAIL AGE_FAIL AWS_FAIL STUB_STAMP STUB_DOW STUB_DOM || true
}

run_backup() {
  set +e
  OUTPUT="$(bash "$BACKUP" 2>&1)"
  STATUS=$?
  set -e
}

reset_case
STUB_STAMP='20261224-020000' STUB_DOW=1 STUB_DOM=24 run_backup
if [ "$STATUS" -eq 0 ] \
  && grep -q 'Uploaded: s3://sms-test-backups/db/school-management-school_db-20261224-020000.dump.age' <<< "$OUTPUT" \
  && [ -f "$CAPTURE/school-management-school_db-20261224-020000.dump.age" ] \
  && [ -f "$CAPTURE/school-management-school_db-20261224-020000.dump.age.sha256" ]; then
  pass "daily backup uploads encrypted dump and checksum"
else
  fail "daily backup uploads encrypted dump and checksum"
  echo "$OUTPUT"
fi

if (cd "$CAPTURE" && sha256sum -c school-management-school_db-20261224-020000.dump.age.sha256 >/dev/null 2>&1); then
  pass "checksum matches uploaded encrypted dump"
else
  fail "checksum matches uploaded encrypted dump"
fi

if grep -q '^ENC:PGDMP-PLAINTEXT-SECRET$' "$CAPTURE/school-management-school_db-20261224-020000.dump.age" \
  && ! grep -q '^PGDMP-PLAINTEXT-SECRET$' "$CAPTURE/school-management-school_db-20261224-020000.dump.age"; then
  pass "uploaded file contains only encrypted content"
else
  fail "uploaded file contains only encrypted content"
fi

if [ "$(wc -l < "$AWS_LOG")" -eq 2 ] \
  && grep -q -- '--endpoint-url https://acct-test.r2.cloudflarestorage.com s3 cp' "$AWS_LOG" \
  && ! grep -q 'weekly/' "$AWS_LOG" && ! grep -q 'monthly/' "$AWS_LOG"; then
  pass "normal day uploads daily files only"
else
  fail "normal day uploads daily files only"
  cat "$AWS_LOG"
fi

if [ ! -e "$(cat "$PG_OUT_PATH_LOG")" ]; then
  pass "plaintext dump is deleted after encryption"
else
  fail "plaintext dump is deleted after encryption"
fi

if [ "$(cat "$PG_PASSWORD_LOG")" = "secret@pass" ] && [ "$(cat "$PG_SSLMODE_LOG")" = "require" ]; then
  pass "connection URL is decoded and sslmode is forwarded"
else
  fail "connection URL is decoded and sslmode is forwarded"
fi

if grep -qx -- 'db.example.test' "$PG_ARGS_LOG" \
  && grep -qx -- '6543' "$PG_ARGS_LOG" \
  && grep -qx -- 'school_db' "$PG_ARGS_LOG" \
  && ! grep -q 'secret' "$PG_ARGS_LOG"; then
  pass "pg_dump receives host, port and database but never the password"
else
  fail "pg_dump receives host, port and database but never the password"
  cat "$PG_ARGS_LOG"
fi

if ! grep -Eq 'secret@pass|secret%40pass|access-key-test|r2-secret-test' <<< "$OUTPUT" \
  && ! grep -Eq 'secret@pass|secret%40pass|access-key-test|r2-secret-test' "$AWS_LOG"; then
  pass "output and provider arguments do not leak secrets"
else
  fail "output and provider arguments do not leak secrets"
fi

reset_case
STUB_STAMP='20261101-020000' STUB_DOW=7 STUB_DOM=01 run_backup
if [ "$STATUS" -eq 0 ] \
  && [ "$(grep -c ' s3 cp ' "$AWS_LOG")" -eq 6 ] \
  && grep -q 's3://sms-test-backups/weekly/school-management-school_db-20261101-020000.dump.age --only-show-errors' "$AWS_LOG" \
  && grep -q 's3://sms-test-backups/weekly/school-management-school_db-20261101-020000.dump.age.sha256 --only-show-errors' "$AWS_LOG" \
  && grep -q 's3://sms-test-backups/monthly/school-management-school_db-20261101-020000.dump.age --only-show-errors' "$AWS_LOG" \
  && grep -q 's3://sms-test-backups/monthly/school-management-school_db-20261101-020000.dump.age.sha256 --only-show-errors' "$AWS_LOG"; then
  pass "Sunday and first-of-month copies go to weekly and monthly"
else
  fail "Sunday and first-of-month copies go to weekly and monthly"
  echo "$OUTPUT"
  cat "$AWS_LOG"
fi

reset_case
export AGE_PUBLIC_KEY='not-an-age-key'
run_backup
if [ "$STATUS" -eq 1 ] && grep -q 'must be an age public key' <<< "$OUTPUT" && [ ! -s "$AWS_LOG" ]; then
  pass "invalid age public key is rejected before dump"
else
  fail "invalid age public key is rejected before dump"
fi

reset_case
unset R2_BUCKET
run_backup
if [ "$STATUS" -eq 1 ] && grep -q 'R2_BUCKET is not set' <<< "$OUTPUT"; then
  pass "missing required environment variable is rejected"
else
  fail "missing required environment variable is rejected"
fi

reset_case
PG_FAIL=1 run_backup
if [ "$STATUS" -eq 1 ] && grep -q 'pg_dump failed' <<< "$OUTPUT" && [ ! -s "$AWS_LOG" ]; then
  pass "pg_dump failure stops the backup before upload"
else
  fail "pg_dump failure stops the backup before upload"
fi

reset_case
AGE_FAIL=1 run_backup
if [ "$STATUS" -eq 1 ] && grep -q 'age encryption failed' <<< "$OUTPUT" && [ ! -s "$AWS_LOG" ]; then
  pass "encryption failure stops the backup before upload"
else
  fail "encryption failure stops the backup before upload"
fi

reset_case
AWS_FAIL=1 run_backup
if [ "$STATUS" -eq 1 ] && grep -q 'upload failed' <<< "$OUTPUT"; then
  pass "upload failure fails the job"
else
  fail "upload failure fails the job"
fi

if grep -Fq 'cron: "0 21 * * *"' "$WORKFLOW" \
  && grep -Fq 'workflow_dispatch:' "$WORKFLOW" \
  && grep -Fq 'concurrency:' "$WORKFLOW" \
  && grep -Fq 'cancel-in-progress: false' "$WORKFLOW" \
  && grep -Fq 'permissions:' "$WORKFLOW" \
  && grep -Fq 'contents: read' "$WORKFLOW" \
  && grep -Fq 'bash scripts/db-backup-r2.sh' "$WORKFLOW" \
  && ! grep -Eq '^  (push|pull_request):' "$WORKFLOW"; then
  pass "backup workflow has daily schedule, manual trigger and concurrency guard"
else
  fail "backup workflow has daily schedule, manual trigger and concurrency guard"
fi

for secret_name in PRODUCTION_DATABASE_URL AGE_PUBLIC_KEY R2_ACCOUNT_ID R2_ACCESS_KEY_ID R2_SECRET_ACCESS_KEY R2_BUCKET; do
  if ! grep -Fq "secrets.$secret_name" "$WORKFLOW"; then
    fail "backup workflow references secret $secret_name"
  fi
done
if [ "$FAILURES" -eq 0 ]; then
  pass "backup workflow references only named repository secrets"
fi

if [ "$FAILURES" -ne 0 ]; then
  echo "$FAILURES db-backup-r2 behavior test(s) failed" >&2
  exit 1
fi
echo "All db-backup-r2 behavior tests passed"
