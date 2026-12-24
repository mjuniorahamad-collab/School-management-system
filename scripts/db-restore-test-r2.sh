#!/usr/bin/env bash
# Automated restore test for the encrypted R2 database backups.
#
# Finds the newest backup under <R2_BACKUP_PREFIX>/, downloads it with its
# SHA-256 checksum, verifies the checksum, decrypts with the age private key,
# restores it into a TEMPORARY PostgreSQL database, and checks that core tables
# were restored with data.
#
# Safety: the target database MUST be on loopback and its name must contain
# "test" or "restore". Production databases are refused before any download.
#
# Required environment variables:
#   AGE_PRIVATE_KEY          age secret key (AGE-SECRET-KEY-1...); never printed
#   R2_ACCOUNT_ID            Cloudflare R2 account id
#   R2_ACCESS_KEY_ID         R2 API token access key
#   R2_SECRET_ACCESS_KEY     R2 API token secret
#   R2_BUCKET                Private R2 bucket containing the backups
#   RESTORE_DATABASE_URL     Disposable loopback PostgreSQL database URL
#
# Optional:
#   R2_ENDPOINT              S3 endpoint override
#   R2_BACKUP_PREFIX         Prefix for daily backups (default: db)
set -euo pipefail

fail() {
  echo "db-restore-test-r2: $*" >&2
  exit 1
}

for var in AGE_PRIVATE_KEY R2_ACCOUNT_ID R2_ACCESS_KEY_ID R2_SECRET_ACCESS_KEY R2_BUCKET RESTORE_DATABASE_URL; do
  [ -n "${!var:-}" ] || fail "$var is not set"
done

for cmd in aws age sha256sum pg_restore psql python3; do
  command -v "$cmd" >/dev/null 2>&1 || fail "$cmd not found on PATH"
done

AGE_PRIVATE_KEY="$(printf '%s' "$AGE_PRIVATE_KEY" | tr -d '\r\n')"
[[ "$AGE_PRIVATE_KEY" == AGE-SECRET-KEY-1* ]] \
  || fail "AGE_PRIVATE_KEY must be an age secret key (AGE-SECRET-KEY-1...)"

# Parse the target URL; the same parser style is used by scripts/db-backup-r2.sh.
DB_URL_RAW="$RESTORE_DATABASE_URL"
case "$DB_URL_RAW" in
  postgresql://*|postgres://*) REST="${DB_URL_RAW#*://}" ;;
  *) fail "RESTORE_DATABASE_URL must start with postgresql:// or postgres://" ;;
esac

AUTH=""
if [[ "$REST" == *"@"* ]]; then
  AUTH="${REST%@*}"
  HOSTPART="${REST##*@}"
else
  HOSTPART="$REST"
fi

USER=""
PASSWORD=""
if [ -n "$AUTH" ]; then
  if [[ "$AUTH" == *:* ]]; then
    USER="${AUTH%%:*}"
    PASSWORD="${AUTH#*:}"
  else
    USER="$AUTH"
  fi
fi

QUERY=""
if [[ "$HOSTPART" == *"?"* ]]; then
  QUERY="${HOSTPART#*\?}"
  HOSTPART="${HOSTPART%%\?*}"
fi
HOSTPORT="${HOSTPART%%/*}"
DBNAME="${HOSTPART#*/}"
DBNAME="${DBNAME%%\?*}"
HOST="$HOSTPORT"
PORT="5432"
if [[ "$HOSTPORT" == *:* ]] && [[ "$HOSTPORT" != *"["* ]]; then
  HOST="${HOSTPORT%%:*}"
  PORT="${HOSTPORT##*:}"
fi

[ -n "$DBNAME" ] || fail "RESTORE_DATABASE_URL has no database name"

urldecode() {
  local s="$1" out="" hex="" i=0
  while [ "$i" -lt "${#s}" ]; do
    local c="${s:i:1}"
    if [ "$c" = "%" ] && [ "$i" -le $((${#s} - 3)) ]; then
      hex="${s:i+1:2}"
      out+="$(printf '%b' "\\x$hex")"
      i=$((i + 3))
    else
      out+="$c"
      i=$((i + 1))
    fi
  done
  printf "%s" "$out"
}
USER="$(urldecode "$USER")"
PASSWORD="$(urldecode "$PASSWORD")"
DBNAME="$(urldecode "$DBNAME")"

case "$HOST" in
  localhost|127.*|::1) ;;
  *) fail "RESTORE_DATABASE_URL must point to a loopback database, not production" ;;
esac
[[ "$DBNAME" == *test* || "$DBNAME" == *restore* ]] \
  || fail "RESTORE_DATABASE_URL database name must contain 'test' or 'restore'"

SSLMODE=""
if [ -n "$QUERY" ]; then
  SSLMODE="$(printf '%s' "$QUERY" | tr '&' '\n' | awk -F= '$1 == "sslmode" { print $2; exit }')"
fi

PREFIX="${R2_BACKUP_PREFIX:-db}"
PREFIX="${PREFIX#/}"
PREFIX="${PREFIX%/}"
[ -n "$PREFIX" ] || fail "R2_BACKUP_PREFIX must not be empty"
ENDPOINT="${R2_ENDPOINT:-https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com}"

umask 077
WORK="$(mktemp -d)"
IDENTITY_FILE="$WORK/age.key"
cleanup() {
  rm -rf "$WORK"
  unset PGPASSWORD AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY AGE_PRIVATE_KEY || true
}
trap cleanup EXIT

printf '%s\n' "$AGE_PRIVATE_KEY" > "$IDENTITY_FILE"
chmod 600 "$IDENTITY_FILE"

export AWS_ACCESS_KEY_ID="$R2_ACCESS_KEY_ID"
export AWS_SECRET_ACCESS_KEY="$R2_SECRET_ACCESS_KEY"
export AWS_DEFAULT_REGION="${AWS_DEFAULT_REGION:-auto}"

aws_r2() {
  aws --endpoint-url "$ENDPOINT" "$@"
}

KEYS_FILE="$WORK/backup-keys.txt"
: > "$KEYS_FILE"
continuation=""
while :; do
  R2_LIST_FILE="$WORK/r2-list.json"
  if [ -n "$continuation" ]; then
    aws_r2 s3api list-objects-v2 --bucket "$R2_BUCKET" --prefix "$PREFIX/" \
      --continuation-token "$continuation" > "$R2_LIST_FILE" \
      || fail "could not list database backups in R2"
  else
    aws_r2 s3api list-objects-v2 --bucket "$R2_BUCKET" --prefix "$PREFIX/" \
      > "$R2_LIST_FILE" \
      || fail "could not list database backups in R2"
  fi
  continuation="$(python3 - "$R2_LIST_FILE" "$KEYS_FILE" <<'PY'
import json
import sys

path, keys_path = sys.argv[1], sys.argv[2]
try:
    with open(path, encoding="utf-8") as fh:
        data = json.load(fh)
except Exception:
    raise SystemExit(1)
if not isinstance(data, dict):
    raise SystemExit(1)
with open(keys_path, "a", encoding="utf-8") as out:
    for obj in data.get("Contents") or []:
        key = obj.get("Key") if isinstance(obj, dict) else None
        if key and str(key).endswith(".dump.age"):
            out.write(str(key) + "\n")
print(data.get("NextContinuationToken") or "", end="")
PY
)" || fail "could not parse the database backup listing"
  [ -n "$continuation" ] || break
done

LATEST_KEY="$(sort "$KEYS_FILE" | tail -n 1)"
[ -n "$LATEST_KEY" ] || fail "no database backups found under s3://$R2_BUCKET/$PREFIX/"

BACKUP_NAME="$(basename "$LATEST_KEY")"
BACKUP_FILE="$WORK/$BACKUP_NAME"
CHECKSUM_FILE="$WORK/$BACKUP_NAME.sha256"
RESTORE_FILE="$WORK/restore.dump"

aws_r2 s3 cp "s3://$R2_BUCKET/$LATEST_KEY" "$BACKUP_FILE" --only-show-errors \
  || fail "could not download backup $LATEST_KEY"
aws_r2 s3 cp "s3://$R2_BUCKET/$LATEST_KEY.sha256" "$CHECKSUM_FILE" --only-show-errors \
  || fail "could not download checksum for $LATEST_KEY"

if ! (cd "$WORK" && sha256sum -c "$BACKUP_NAME.sha256" >/dev/null 2>&1); then
  fail "checksum verification failed for $BACKUP_NAME"
fi

if ! age --decrypt --identity "$IDENTITY_FILE" --output "$RESTORE_FILE" "$BACKUP_FILE"; then
  fail "age decryption failed for $BACKUP_NAME"
fi
rm -f "$BACKUP_FILE" "$IDENTITY_FILE"
[ -s "$RESTORE_FILE" ] || fail "decrypted database dump is empty"

PG_COMMON=(
  --host "$HOST"
  --port "$PORT"
  --username "$USER"
  --dbname "$DBNAME"
)

if [ -n "$SSLMODE" ]; then
  PGPASSWORD="$PASSWORD" PGSSLMODE="$SSLMODE" pg_restore \
    --no-owner --no-privileges --clean --if-exists --exit-on-error --single-transaction \
    "${PG_COMMON[@]}" "$RESTORE_FILE" || fail "pg_restore failed"
else
  PGPASSWORD="$PASSWORD" pg_restore \
    --no-owner --no-privileges --clean --if-exists --exit-on-error --single-transaction \
    "${PG_COMMON[@]}" "$RESTORE_FILE" || fail "pg_restore failed"
fi

query_count() {
  local sql="$1"
  if [ -n "$SSLMODE" ]; then
    PGPASSWORD="$PASSWORD" PGSSLMODE="$SSLMODE" psql --no-psqlrc --tuples-only --no-align \
      --set ON_ERROR_STOP=1 "${PG_COMMON[@]}" --command "$sql"
  else
    PGPASSWORD="$PASSWORD" psql --no-psqlrc --tuples-only --no-align \
      --set ON_ERROR_STOP=1 "${PG_COMMON[@]}" --command "$sql"
  fi
}

school_count="$(query_count 'SELECT count(*) FROM "School";' | tr -d '[:space:]')" \
  || fail "restore verification query failed for School"
user_count="$(query_count 'SELECT count(*) FROM "User";' | tr -d '[:space:]')" \
  || fail "restore verification query failed for User"
student_count="$(query_count 'SELECT count(*) FROM "Student";' | tr -d '[:space:]')" \
  || fail "restore verification query failed for Student"
invoice_count="$(query_count 'SELECT count(*) FROM "FeeInvoice";' | tr -d '[:space:]')" \
  || fail "restore verification query failed for FeeInvoice"
migration_count="$(query_count 'SELECT count(*) FROM "_prisma_migrations";' | tr -d '[:space:]')" \
  || fail "restore verification query failed for _prisma_migrations"

for count_value in "$school_count" "$user_count" "$student_count" "$invoice_count" "$migration_count"; do
  [[ "$count_value" =~ ^[0-9]+$ ]] || fail "restore verification returned a non-numeric count"
done

[ "$migration_count" -ge 1 ] || fail "restored database has no applied migrations"
[ "$school_count" -ge 1 ] || fail "restored database has no School rows"
[ "$user_count" -ge 1 ] || fail "restored database has no User rows"

echo "Restore test passed for $LATEST_KEY"
echo "Restored rows: School=$school_count User=$user_count Student=$student_count FeeInvoice=$invoice_count migrations=$migration_count"
