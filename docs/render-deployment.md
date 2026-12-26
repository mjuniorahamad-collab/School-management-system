# Render Production Deployment

Production runs on Render in the **Singapore** region as the web service
`school-management-system-sg`.

- URL: https://school-management-system-sg.onrender.com
- Health check: `GET /api/v1/ready`
- Database and photo storage: Supabase (Singapore)
- Auto-deploy: on every push to `main`

Migrations and production bootstrap are explicit manual steps. They never run
on app boot. See `docs/operations-runbook.md` for the guarded commands.

Auto-deploy last verified: 2026-12-16.

## Free-plan keep-alive and uptime monitoring

The production service is on Render's **free** plan. A free web service sleeps
after about 15 minutes without traffic. Every deploy also restarts the service,
and the free plan has no zero-downtime deploy. During sleep, wake-up and deploy
restarts Render's edge can return `502 Bad Gateway` before a request reaches
the app.

### Keep-alive workflow

`.github/workflows/keep-alive.yml` pings `GET /api/v1/live` every 5 minutes
(and can be started manually with `workflow_dispatch`). It does not query the
database and retries up to four times, so a short wake-up or deploy restart can
finish without failing the run.

Limits to keep in mind:

- GitHub Actions cron is best-effort and can run a few minutes late under load.
  The minimum supported schedule interval is 5 minutes.
- GitHub disables scheduled workflows after 60 days without repository activity.
  Re-enable the workflow from the Actions tab if it stops running.
- On a private repository, each run uses Actions minutes. If the repository is
  public, standard GitHub-hosted runners are free.
- Keep-alive reduces sleep, but it cannot remove the short 502 window during a
  deploy. Upgrade to a paid always-on Render instance for no spin-down and
  zero-downtime deploys.

### Uptime monitor settings

Point the uptime monitor at `GET /api/v1/live` (process liveness). Use:

- interval: 5–10 minutes;
- request timeout: 60–90 seconds (cold wake-up can take this long);
- retries / confirmation: 2–3 consecutive failures, or a 3–5 minute delay,
  before sending an alert;
- during planned deploys: pause the monitor or accept alerts for the ~2–3 minute
  restart window.

Expected `502` responses for up to a few minutes during a deploy or cold
wake-up are normal on the free plan. A `502` that lasts longer, or a failing
`/api/v1/live` check when no deploy is running, needs investigation.
