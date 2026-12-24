#!/usr/bin/env bash
# Production database backup: pg_dump -> age encryption -> SHA-256 checksum ->
# Cloudflare R2 upload. Designed for the scheduled GitHub Actions workflow
# (.github/workflows/db-backup.yml), and also runnable locally with the same
# environment variables.
#
# Required environment variables:
#   DATABASE_URL            PostgreSQL connection URL (use the Supabase session
#                           pooler URL; reachable over IPv4 from GitHub runners)
#   AGE_PUBLIC_KEY          age recipient public key (age1...)
#   R2_ACCOUNT_ID           Cloudflare R2 account id
#   R2_ACCESS_KEY_ID        R2 API token access key (Object Read & Write)
#   R2_SECRET_ACCESS_KEY    R2 API token secret
#   R2_BUCKET               Private R2 bucket name
#
# Optional:
#   R2_BACKUP_PREFIX        Key prefix for daily backups (default: db)
#   R2_ENDPOINT             S3 endpoint override
#                           (default: https://<R2_ACCOUNT_ID>.r2.cloudflarestorage.com)
#
# Output keys (private bucket):
#   <prefix>/school-management-<database>-<UTC timestamp>.dump.age
#   <prefix>/school-management-<database>-<UTC timestamp>.dump.age.sha256
# On Sunday (UTC) each backup is also copied to weekly/, and on the 1st (UTC)
# to monthly/, for the R2 lifecycle retention tiers.
#
# Secrets are passed only to child processes (PGPASSWORD / AWS_* variables) and
# are never printed. The unencrypted dump exists only in a private temp dir and
# is deleted as soon as encryption finishes.
set -euo pipefail

fail() {
  echo "db-backup-r2: $*" >&2
  exit 1
}

for var in DATABASE_URL AGE_PUBLIC_KEY R2_ACCOUNT_ID R2_ACCESS_KEY_ID R2_SECRET_ACCESS_KEY R2_BUCKET; do
  [ -n "${!var:-}" ] || fail "$var is not set"
done

for cmd in pg_dump age sha256sum aws; do
  command -v "$cmd" >/dev/null 2>&1 || fail "$cmd not found on PATH"
done

[[ "$AGE_PUBLIC_KEY" == age1* ]] || fail "AGE_PUBLIC_KEY must be an age public key (age1...)"

# Parse the connection URL the same way as scripts/db-backup.sh; credentials
# never appear in process arguments or logs.
DB_URL_RAW="$DATABASE_URL"
case "$DB_URL_RAW" in
  postgresql://*|postgres://*) REST="${DB_URL_RAW#*://}" ;;
  *) fail "DATABASE_URL must start with postgresql:// or postgres://" ;;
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

[ -n "$DBNAME" ] || fail "DATABASE_URL has no database name"

# URL-decode individual components (e.g. %40 -> @, %3A -> :).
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
WORK_DIR="$(mktemp -d)"
cleanup() {
  rm -rf "$WORK_DIR"
  unset PGPASSWORD AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY || true
}
trap cleanup EXIT

STAMP="$(date -u +%Y%m%d-%H%M%S)"
DAY_OF_WEEK="$(date -u +%u)"
DAY_OF_MONTH="$(date -u +%d)"

SAFE_DB="$(printf '%s' "$DBNAME" | tr -c 'A-Za-z0-9_-' '_')"
BASE="school-management-${SAFE_DB}-${STAMP}.dump.age"
CHECKSUM_NAME="${BASE}.sha256"
DUMP_FILE="$WORK_DIR/school-management-${SAFE_DB}-${STAMP}.dump"
ENC_FILE="$WORK_DIR/$BASE"
CHECKSUM_FILE="$WORK_DIR/$CHECKSUM_NAME"

PG_ARGS=(
  --format=custom
  --no-owner
  --no-privileges
  --host "$HOST"
  --port "$PORT"
  --username "$USER"
  --dbname "$DBNAME"
  --file "$DUMP_FILE"
)

if [ -n "$SSLMODE" ]; then
  PGPASSWORD="$PASSWORD" PGSSLMODE="$SSLMODE" pg_dump "${PG_ARGS[@]}" || fail "pg_dump failed"
else
  PGPASSWORD="$PASSWORD" pg_dump "${PG_ARGS[@]}" || fail "pg_dump failed"
fi

[ -s "$DUMP_FILE" ] || fail "pg_dump produced an empty file"
echo "Dump complete: $(du -k "$DUMP_FILE" | cut -f1) KB"

age --encrypt --recipient "$AGE_PUBLIC_KEY" --output "$ENC_FILE" "$DUMP_FILE" \
  || fail "age encryption failed"
rm -f "$DUMP_FILE"

[ -s "$ENC_FILE" ] || fail "encrypted backup is empty"

(cd "$WORK_DIR" && sha256sum "$BASE" > "$CHECKSUM_NAME")
HASH="$(cut -d' ' -f1 "$CHECKSUM_FILE")"
[ -n "$HASH" ] || fail "could not compute checksum"

export AWS_ACCESS_KEY_ID="$R2_ACCESS_KEY_ID"
export AWS_SECRET_ACCESS_KEY="$R2_SECRET_ACCESS_KEY"
export AWS_DEFAULT_REGION="${AWS_DEFAULT_REGION:-auto}"

upload() {
  local src="$1" key="$2"
  aws --endpoint-url "$ENDPOINT" s3 cp "$src" "s3://$R2_BUCKET/$key" --only-show-errors \
    || fail "upload failed: s3://$R2_BUCKET/$key"
}

copy_in_bucket() {
  local from="$1" to="$2"
  aws --endpoint-url "$ENDPOINT" s3 cp "s3://$R2_BUCKET/$from" "s3://$R2_BUCKET/$to" --only-show-errors \
    || fail "copy failed: s3://$R2_BUCKET/$to"
}

upload "$ENC_FILE" "$PREFIX/$BASE"
upload "$CHECKSUM_FILE" "$PREFIX/$CHECKSUM_NAME"
echo "Uploaded: s3://$R2_BUCKET/$PREFIX/$BASE ($(du -k "$ENC_FILE" | cut -f1) KB)"
echo "SHA-256: $HASH"

if [ "$DAY_OF_WEEK" = "7" ]; then
  copy_in_bucket "$PREFIX/$BASE" "weekly/$BASE"
  copy_in_bucket "$PREFIX/$CHECKSUM_NAME" "weekly/$CHECKSUM_NAME"
  echo "Weekly copy: s3://$R2_BUCKET/weekly/$BASE"
fi

if [ "$DAY_OF_MONTH" = "01" ]; then
  copy_in_bucket "$PREFIX/$BASE" "monthly/$BASE"
  copy_in_bucket "$PREFIX/$CHECKSUM_NAME" "monthly/$CHECKSUM_NAME"
  echo "Monthly copy: s3://$R2_BUCKET/monthly/$BASE"
fi
