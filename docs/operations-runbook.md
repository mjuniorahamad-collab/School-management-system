# Operations Runbook — School Management System

Operational procedures for the School Management System: database backup and
restore, container deployment, request tracing, and verification checks.

## Prerequisites

- PostgreSQL **client tools** (`pg_dump`, `pg_restore`) on PATH. These come with
  the PostgreSQL distribution (the same binaries used by the optional local
  workflow) — the server itself does not need them for day-to-day operation.
- API/server toolchain: Node.js >= 22.18 and `npm` (see README).
- For the container deployment: Docker with `docker compose` (v2).

Scripts are provided for both PowerShell (Windows) and bash (Linux/macOS/CI).
The two `.ps1`/`.sh` pairs have identical behavior; pick the one matching the
host.

## Configuration

| Setting | Where | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | `.env` or environment | Target server/database for backup and restore |
| `RESTORE_DATABASE_URL` | Environment only | Direct, unpooled URL for the same database; required when `DATABASE_URL` is pooled during restore |
| `MIGRATION_DATABASE_URL` | Environment, root `.env`, or secret store | Direct, unpooled URL for the same database; required when `DATABASE_URL` is pooled during migration |
| `PRODUCTION_DATABASE_HOST` / `PRODUCTION_DATABASE_NAME` | `.env` or environment | Production endpoint identity used by guarded remote migrations and seeds |
| `TRUST_PROXY` | `.env` or environment | Set `true` when the API runs behind a reverse proxy so logs/rate-limit see the real client IP |
| `AUTH_RATE_LIMIT_MAX` / `AUTH_RATE_LIMIT_WINDOW_MINUTES` | `.env` | Auth brute-force protection window |

Backup scripts read `DATABASE_URL` from the environment first, then the first
non-comment `DATABASE_URL=` line in the root `.env`. Restore scripts read
`DATABASE_URL` (and `RESTORE_DATABASE_URL` when needed) from the environment
only — they have **no `.env` fallback**. Passwords are only injected via the
`PGPASSWORD` environment variable scoped to the child `pg_dump`/`pg_restore`
process and are **never printed**.

## Database backups

Create a custom-format dump in `backups/`, keeping the 14 most recent:

```sh
# PowerShell
./scripts/db-backup.ps1

# bash
./scripts/db-backup.sh
```

Customize directory and retention count:

```sh
./scripts/db-backup.ps1 -OutDir "D:\ops\db-backups" -Retain 30
./scripts/db-backup.sh /srv/backups 30          # positional: OUT_DIR RETAIN
```

Output has no owner/privilege metadata and is named
`school-management-<database>-<YYYYMMDD-HHMMSS>.dump`. Old files matching the
prefix beyond the retention count are pruned automatically. Exit code is
non-zero on any failure (connection, pg_dump error), and a failed dump is
removed rather than left half-written.

Schedule nightly backups with the host scheduler (adjust retention to match):

```sh
# cron (nightly 01:30)
30 1 * * * cd /opt/school-management && ./scripts/db-backup.sh >> backups/backup.log 2>&1
```

```powershell
# Task Scheduler (PowerShell 5.1+); register a scheduled task that runs:
powershell -NoProfile -ExecutionPolicy Bypass -File "C:\repo\scripts\db-backup.ps1"
```

Backup files are sensitive (full student/staff/financial data). Store them
encrypted at rest, restrict access, and treat them like production secrets.
The `backups/` directory is git-ignored; never commit `.dump` files.

## Profile-photo object storage

Profile photos are **not** in PostgreSQL — the DB stores only the object key
in each entity's `photoUrl` column (e.g. `photos/<schoolId>/students/<uuid>.jpg`).

- **Local provider (`STORAGE_PROVIDER=local`):** photos live in the persistent
  `server/uploads/` directory (git-ignored, configurable via
  `STORAGE_LOCAL_DIR`). Back it up alongside the database with the same
  schedule/rotation, and restore it with the DB so keys never dangle.
- **Supabase native Storage (`STORAGE_PROVIDER=supabase`):** photos live in the
  Supabase Storage bucket named by `SUPABASE_BUCKET` under the tenant-scoped
  key prefixes. Store the bucket as primary data: enable object versioning or a
  lifecycle/replication backup in the Supabase console, never treat it as
  ephemeral. The server-side `SUPABASE_SERVICE_ROLE_KEY` must stay server-only.
- Photos are sensitive personal data (student/minor images). Keep the bucket
  **private** (all reads go through the authenticated photo routes, never a
  public URL), and restrict access to the backup artifacts.
- The key prefix embeds the owning `schoolId`, so a leaked key cannot be used
  to fetch another tenant's objects; restore into the same tenant namespace.

## Database restore

**Restoring destroys the current contents** of the target database. The scripts
apply the dump with `--clean --if-exists --single-transaction` and require the
exact target identity: host, port and database must be confirmed explicitly.
`-Yes`/`--yes` only skips the final destructive-command prompt; it never
replaces the identity confirmations. Non-interactive runs require all three
confirmations plus `-Yes`/`--yes`.

```powershell
# PowerShell — prompts for "YES" after the identity is confirmed
./scripts/db-restore.ps1 -File backups/school-management-school-20260901-013000.dump `
  -ConfirmHost ep-example.neon.tech -ConfirmPort 5432 -ConfirmDatabase neondb

# PowerShell — non-interactive (CI / drills)
./scripts/db-restore.ps1 -File backups/school-management-school-20260901-013000.dump `
  -ConfirmHost ep-example.neon.tech -ConfirmPort 5432 -ConfirmDatabase neondb -Yes
```

```sh
# bash — prompts for "YES" after the identity is confirmed
./scripts/db-restore.sh backups/school-management-school-20260901-013000.dump \
  --confirm-host ep-example.neon.tech --confirm-port 5432 --confirm-database neondb

# bash — non-interactive (CI / drills)
./scripts/db-restore.sh backups/school-management-school-20260901-013000.dump \
  --confirm-host ep-example.neon.tech --confirm-port 5432 --confirm-database neondb --yes

# dry run: validate the target, confirmations and backup file without restoring
./scripts/db-restore.sh backups/school-management-school-20260901-013000.dump \
  --confirm-host ep-example.neon.tech --confirm-port 5432 --confirm-database neondb \
  --validate-only
```

Replace the example host/port/database with the real target. `DATABASE_URL` must
be exported in the environment before invoking either script. If it uses a
pooled endpoint, export `RESTORE_DATABASE_URL` with the direct, unpooled URL for
the same database; the script rejects a different host, port or database. Do
not invoke `pg_restore` directly or omit the confirmations to bypass these
checks.

Post-restore, the API reads the database from `DATABASE_URL`; no server restart
data is cached, so the next request sees the restored data immediately (see
[Verification checks](#verification-checks) for the smoke list).

### Disaster-recovery procedure

1. **Stop writes** (scale API down, or accept a short window for small installs).
2. `./scripts/db-backup.sh` — snapshot the current state *before* any restore.
3. Export `DATABASE_URL` (and `RESTORE_DATABASE_URL` if it is pooled), then
   restore with the exact target identity:
   `./scripts/db-restore.sh <selected.dump> --confirm-host <host> --confirm-port <port> --confirm-database <database> --yes`
   (PowerShell: `./scripts/db-restore.ps1 -File <selected.dump> -ConfirmHost <host> -ConfirmPort <port> -ConfirmDatabase <database> -Yes`).
4. **Apply any migrations** created since the dump through the guarded wrapper:
   `npm run generate:prisma && npm run db:migrate -- --confirm-host <host> --confirm-port <port> --confirm-database <database>`.
   Add `--allow-production` when the target is production-equivalent. A remote
   target also requires `PRODUCTION_DATABASE_HOST` and
   `PRODUCTION_DATABASE_NAME`; a pooled `DATABASE_URL` requires a direct
   `MIGRATION_DATABASE_URL` naming the same database. Never run
   `npx prisma migrate deploy` directly for a remote target. (The repo never
   runs migrations automatically.)
5. Re-run the verification checks below, including the auth smoke — a restored
   DB must still sign in an existing active user.
6. Write down the successful restore timestamp and dump file.

Practice at least one restore drill (including into a scratch database) so the
procedure is routine before an incident.

## Container deployment

Build and start the production stack (API + PostgreSQL):

```sh
cp .env.example .env   # set DATABASE_URL, SEED_ADMIN_EMAIL, SEED_ADMIN_PASSWORD
docker compose -f docker-compose.prod.yml up -d --build
docker compose -f docker-compose.prod.yml logs -f api
```

The API container serves both the API (`/api/v1`) and the built frontend
(`/`), so a single published port fronts the whole app. Health checks:

```sh
curl -fsS http://localhost/api/v1/live   # process liveness; does not query PostgreSQL
curl -i    http://localhost/api/v1/ready  # 200 when ready, 503 when the DB is unavailable
```

`/api/v1/ready` is the intended Render HTTP health-check endpoint. It uses a
bounded, single-flight `SELECT 1` probe, so repeated concurrent health checks do
not create overlapping database probes. `/api/v1/health` remains available for
backward compatibility and retains its legacy hybrid response.

Health probes are unauthenticated and do not require a school/tenant header.
Authentication and RBAC still protect application data routes; `/auth/login`
and `/auth/refresh` are intentionally public. Keep `TRUST_PROXY=true` when the
container sits behind any reverse proxy; the terminal checks in this runbook
assume it too.

**Migrations run as an explicit guarded deploy step**, never on boot. The
compiled wrapper ships in the image and validates the target identity before
invoking Prisma:

```sh
docker compose -f docker-compose.prod.yml exec api \
  node server/dist/scripts/guarded-migrate.js deploy \
  --confirm-host postgres --confirm-port 5432 \
  --confirm-database school_management --allow-production
```

Replace `school_management` with the actual `POSTGRES_DB` value. The default
compose stack sets `PRODUCTION_DATABASE_HOST=postgres` and
`PRODUCTION_DATABASE_NAME` to the same database, so the target is
production-equivalent and `--allow-production` is required.

From a host checkout targeting a remote staging or production database, use the
same wrapper:

```sh
npm run db:migrate -- \
  --confirm-host ep-example.neon.tech --confirm-port 5432 \
  --confirm-database neondb
# add --allow-production only when the target matches PRODUCTION_DATABASE_HOST
# and PRODUCTION_DATABASE_NAME
```

A remote target requires `PRODUCTION_DATABASE_HOST` and
`PRODUCTION_DATABASE_NAME`. If `DATABASE_URL` is pooled, set
`MIGRATION_DATABASE_URL` to the direct, unpooled URL for the same database.
Never bypass the wrapper with a direct `npx prisma migrate deploy`. Run the
guarded migration after deploying a release that changes the schema, in a
maintenance window, and verify with the checks below.

For local development against a loopback or Unix-socket database, use
`npm run db:migrate:dev`; it refuses non-local targets.

## Production bootstrap

After the first migration is applied to a **blank** production database, run
the bootstrap script to create the structural/master records: school, current
academic session, the full permission catalog (119 codes), 10 roles with their
grants, and the initial super admin identity.

The script requires `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` to be set in
the environment (same as local development). It is safe to run multiple times:
structural rows are upserted idempotently; if the admin email already exists
the script **aborts** (never overwrites a password hash).

```sh
# Read-only preflight — reports what would be created/reconciled
npm run bootstrap:production -- --check

# Transactional write — idempotent, safe to re-run
npm run bootstrap:production

# Read-only post-run report — confirms everything is in place
npm run bootstrap:production -- --verify
```

The script is in `server/prisma/bootstrap-production.ts` and runs via `tsx`. It
must be executed **after** the guarded deploy migration so the schema tables
exist. In a container workflow:

```sh
docker compose -f docker-compose.prod.yml exec api \
  node server/dist/scripts/guarded-migrate.js deploy \
  --confirm-host postgres --confirm-port 5432 \
  --confirm-database school_management --allow-production
docker compose -f docker-compose.prod.yml exec api npm run bootstrap:production -- --verify
```

## Request tracing and operational logging

Every HTTP request produces one structured log line (JSON) on
`console.info`, emitted when the response finishes:

```json
{"level":"info","ts":"2026-09-07T02:40:00.750Z","component":"api","method":"POST","url":"/api/v1/auth/login","status":200,"durationMs":12.3,"requestId":"a1b2c3d4e5f6a7b8","userId":"17d065bc-..."}
```

- `requestId` — a server-generated `X-Request-Id` (16-hex). A client-supplied
  `X-Request-Id` is forwarded only when it matches a safe opaque pattern; errors
  and slow requests can be correlated end-to-end by this value, which is echoed
  on every response in the same header.
- `userId` — the authenticated user id when the request carried a valid session
  (absent for anonymous requests like login/refresh/health).
- `status` / `durationMs` — outcome and latency; pairs with the central error
  handler (which logs full server-side detail for failures without leaking it
  to the client).

Example greps:

```sh
# all requests for one trace
grep -F '"requestId":"a1b2c3d4e5f6a7b8"' /var/log/api.log
# slow requests
grep -F '"component":"api"' /var/log/api.log | awk -F'"durationMs":' '{ if ($2+0 > 1000) print }'
```

## Verification checks

After a deploy, restore, config change, or container rebuild:

1. `curl -fsS <host>/api/v1/live` — `200` while the process can serve requests.
2. `curl -i <host>/api/v1/ready` — `200` when PostgreSQL is reachable, or `503`
   with `{ "success": false, "error": { "code": "SERVICE_UNAVAILABLE", ... } }`
   when the bounded database probe fails.
3. `curl -fsS <host>/api/v1/health` — `200` for the retained legacy response;
   `data.database` is `"ok"` or `"unreachable"` as before.
4. Unknown `/api/v1/*` route — `404` with the error envelope
   `{ "success": false, "error": { "code": "NOT_FOUND", ... } }`.
5. Auth smoke — login returns `200` + `HttpOnly` session cookies (with
   `Secure` added automatically in production), `GET /api/v1/auth/me` returns
   the user with roles/permissions, `POST /api/v1/auth/logout` revokes the
   session, and `me` after logout is `401`.
6. Frontend `GET /` serves the SPA HTML (container deploy), and a deep client
   route (e.g. `/dashboard`) falls back to `index.html`.
7. `X-Request-Id` is present on every response.

## Automated production backup (Phase 1)

A GitHub Actions workflow (`.github/workflows/db-backup.yml`) runs every day at
21:00 UTC (02:00 PKT) and can also be started manually (`workflow_dispatch`).
It runs `scripts/db-backup-r2.sh`, which:

1. Runs `pg_dump` in custom format.
2. Encrypts the dump with `age` using the production public key.
3. Writes a SHA-256 checksum file for the encrypted dump.
4. Uploads both files to a private Cloudflare R2 bucket.
5. On Sunday (UTC) copies the backup to `weekly/`; on the 1st (UTC) copies it
   to `monthly/`. This uses only free R2 storage and does not require a paid
   Supabase plan.

The unencrypted dump exists only in a private temporary directory during the
job and is deleted right after encryption. GitHub sends the normal workflow
failure notification if a run fails; enable workflow notifications on the
repository to receive them.

### One-time setup

1. Create a private Cloudflare R2 bucket (for example `sms-prod-backups`). Do
   not enable public access.
2. Create an R2 API token with Object Read & Write access limited to that
   bucket. Note the Access Key ID, Secret Access Key, and the Cloudflare
   Account ID.
3. Add R2 lifecycle rules on the bucket:
   - prefix `db/`: delete objects after 14 days;
   - prefix `weekly/`: delete objects after 60 days;
   - prefix `monthly/`: delete objects after 190 days;
   - prefix `photos/trash/`: delete objects after 30 days (Phase 2).
4. Generate an `age` key pair on a trusted machine:
   `age-keygen -o age-production-key.txt`.
   Add the public key (`age1...`) as `AGE_PUBLIC_KEY`. Keep the private key in
   a password manager or offline storage for restore; never commit it.
5. Add these GitHub repository secrets (Settings -> Secrets and variables ->
   Actions):
   - `PRODUCTION_DATABASE_URL` - Supabase session pooler URL (port `5432`,
     IPv4 reachable) with `sslmode=require` if required by the pooler;
   - `AGE_PUBLIC_KEY` - the age public key;
   - `R2_ACCOUNT_ID`;
   - `R2_ACCESS_KEY_ID`;
   - `R2_SECRET_ACCESS_KEY`;
   - `R2_BUCKET`.
6. Start the workflow once with `workflow_dispatch` and confirm the encrypted
   dump and `.sha256` file exist under `db/` in the bucket.

### Restore check (manual, until the automated test in Phase 3)

Download the `.dump.age` and `.dump.age.sha256` files, then:

```sh
sha256sum -c school-management-<db>-<timestamp>.dump.age.sha256
age --decrypt -i age-production-key.txt \
  --output restore.dump school-management-<db>-<timestamp>.dump.age
pg_restore --clean --if-exists --no-owner --no-privileges \
  --host <host> --port <port> --username <user> --dbname <scratch-db> restore.dump
```

Never restore a production dump directly over the production database. Use a
scratch database for the check.

## Automated production photo backup (Phase 2)

A second GitHub Actions workflow (`.github/workflows/photos-backup.yml`) runs
weekly on Sunday at 22:00 UTC (Monday 03:00 PKT) and can also be started
manually (`workflow_dispatch`). It runs `scripts/photos-backup-r2.sh` against
the private Supabase Storage bucket and stores backups in the same R2 bucket
as the database backups, using the same `age` public key.

It is incremental. Each run lists the `photos/` folder in Supabase Storage,
compares every object's `updated_at` and `size` with the previous index, and
downloads only new or changed photos. Unchanged photos are skipped. The script
also lists the current `photos/objects/` keys in R2: if an unchanged photo's
active encrypted copy or checksum is missing, it re-uploads the photo directly
(reported as `healed`) without creating a trash copy.

Bucket layout on R2:

- `photos/objects/<path without photos/>.age` - encrypted current photo;
- `photos/objects/<path without photos/>.age.sha256` - SHA-256 checksum of
  that encrypted file;
- `photos/trash/<UTC run stamp>/<...>.age(.sha256)` - deleted or replaced
  versions, removed after 30 days by the R2 lifecycle rule;
- `photos/state/index.json` - the incremental index (object keys, timestamps
  and sizes only; it contains no photo bytes).

Active photo backups do not expire while the source photo exists. Deleted or
replaced versions stay in `photos/trash/` for 30 days, matching the photo
retention decision. The index is replaced only after every upload and trash
copy succeeds. A partial failed run therefore retries the missing photos on
the next run. If the source listing returns zero photos while the index is not
empty, the script stops instead of trashing every backup.

### Setup

1. Add the `photos/trash/`: 30 days lifecycle rule to the R2 bucket (see the
   one-time setup above).
2. Add these three GitHub repository secrets in addition to the Phase 1
   secrets:
   - `SUPABASE_STORAGE_URL` - `https://<project-ref>.supabase.co/storage/v1`;
   - `SUPABASE_SERVICE_ROLE_KEY` - server-side service_role key (never commit
     or share it);
   - `SUPABASE_BUCKET` - name of the private Supabase Storage bucket.
3. Start the workflow once with `workflow_dispatch` and check that the R2
   bucket now has `photos/objects/...`, checksums and
   `photos/state/index.json`.

### Restore check

Download the encrypted object and its checksum (relative path comes from
`photos/state/index.json`, with the leading `photos/` removed):

```sh
aws s3 cp s3://<bucket>/photos/objects/<relative>.age ./<basename>.age \
  --endpoint-url https://<account-id>.r2.cloudflarestorage.com
aws s3 cp s3://<bucket>/photos/objects/<relative>.age.sha256 ./<basename>.age.sha256 \
  --endpoint-url https://<account-id>.r2.cloudflarestorage.com
sha256sum -c <basename>.age.sha256
age --decrypt -i age-production-key.txt -o photo.jpg <basename>.age
```

Use the exact basename of the `.age` file when saving it, because the checksum
file refers to that name. Deleted or replaced photos are restored the same way
from `photos/trash/<run stamp>/...`.

## Automated database restore test (Phase 3)

A third GitHub Actions workflow (`.github/workflows/db-restore-test.yml`) runs
monthly on the 1st at 23:00 UTC (04:00 PKT on the 2nd) and can also be started
manually (`workflow_dispatch`). It never connects to the production database.
The workflow starts a temporary `postgres:17-alpine` service on the GitHub
runner and runs `scripts/db-restore-test-r2.sh`, which:

1. Finds the newest daily backup under `db/` in the R2 bucket.
2. Downloads the `.dump.age` file and its `.sha256` checksum.
3. Verifies the checksum before decryption.
4. Decrypts the dump with the age private key.
5. Restores it into the temporary loopback database.
6. Checks that migrations, `School`, `User`, `Student`, `FeeInvoice` tables are
   present, that `School` and `User` have at least one row, and prints the
   restored row counts.

The script refuses any database target that is not on loopback, or whose name
does not contain `test` or `restore`. A checksum failure, decryption failure,
restore failure or empty core table fails the workflow, and GitHub sends the
normal workflow failure notification.

### Setup

Add one more GitHub repository secret:

- `AGE_PRIVATE_KEY` - the full private key text from `age-production-key.txt`
  (`AGE-SECRET-KEY-1...`). This is used only by the restore test workflow.
  Never commit it or share it in chat. Keep the same key in the password
  manager/offline copy needed for manual disaster recovery.

The restore test reuses `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`,
`R2_SECRET_ACCESS_KEY` and `R2_BUCKET`. It does not need
`PRODUCTION_DATABASE_URL` or any Supabase database password.

Run the workflow once with `workflow_dispatch` after at least one database
backup exists, and confirm the run succeeds and prints plausible row counts.
The monthly run then repeats this check automatically.

## Security notes

- Dumps contain the full database (PII included). Encrypt at rest, restrict
  access, and never commit them (`.gitignore` covers `backups/` and `*.dump`).
- The scripts never print connection credentials.
- `DATABASE_URL` in `.env` is git-ignored; only `.env.example` (which carries no
  secrets) is committed.
- Rotate the DB password if a dump file or `.env` is ever exposed.

## Limitations

- Restore is full-database only (dump -> target); there is no row-level or
  directory restore. For point-in-time recovery, pair the nightly dump with the
  WAL strategy of the hosting provider.
- Dumps are not portable across PostgreSQL major versions; restore onto the
  same or a newer minor/major that pg_dump/restore of that version supports.
- The scripts need the PostgreSQL client tools — they do not use node or the
  Prisma client.
