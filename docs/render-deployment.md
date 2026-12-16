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
