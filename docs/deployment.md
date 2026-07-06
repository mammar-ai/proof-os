# Deploying Proof OS

This is a from-scratch guide — it assumes none of the following exist yet:
a GitHub remote for this repo, a hosted Supabase project, a Render account,
or a Vercel account. Every step below requires one of your own accounts;
none of this can be done from a terminal on your behalf.

## 1. Push this repo to GitHub

Both Render and Vercel deploy cleanly from a connected Git repo (auto-deploy
on every push to `main`). Create an empty GitHub repo, then:

```bash
git remote add origin <your-repo-url>
git push -u origin main
```

## 2. Provision a hosted Supabase project

1. Create a new project at supabase.com (free tier is enough to start).
2. Apply the schema: `psql "<hosted-connection-string>" -f proof-os-schema.sql`
   (the connection string is under Project Settings → Database; use the
   "connection pooling" string if the direct one is refused by your network).
3. Under Project Settings → API, note down:
   - **Project URL** → this is `SUPABASE_URL` (apps/api) / `NEXT_PUBLIC_SUPABASE_URL` (apps/web)
   - **anon public key** → `SUPABASE_ANON_KEY` / `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - **service_role key** → `SUPABASE_SERVICE_ROLE_KEY` (apps/api only — never expose this to apps/web)
4. Under Project Settings → API → JWT Settings, note the **JWT Secret** →
   `SUPABASE_JWT_SECRET` (apps/api).
5. **Redirect URLs (do not skip this — this exact class of bug has broken
   magic-link once already, locally):** under Authentication → URL
   Configuration, set:
   - **Site URL** to your deployed Vercel URL (e.g. `https://proof-os.vercel.app`)
   - **Redirect URLs** to include `https://proof-os.vercel.app/auth/callback`
     (add your final custom domain too, if you set one up later — every
     domain that can complete a login needs its own entry here, this
     dashboard setting is the hosted-project equivalent of local
     `supabase/config.toml`'s `additional_redirect_urls`, and is not
     controlled by that file at all once you're off localhost).

## 3. Deploy apps/api to Render

1. In the Render dashboard: New → Blueprint, connect the GitHub repo pushed
   in step 1. Render reads `render.yaml` from the repo root automatically.
2. When prompted for the env vars marked `sync: false` in `render.yaml`,
   fill in the 4 Supabase values from step 2, plus:
   - `WEB_ORIGIN` — leave this blank/unset for now (or use a placeholder
     like `http://localhost:3000`). You don't have a Vercel URL yet —
     you'll come back and set this after step 4 deploys apps/web and you
     know its real URL (see the new step added at the end of step 4 below).
     This is what apps/api's CORS config (`configure-app.ts`) allows.
   - `PROVIDER_KEY_ENCRYPTION_KEY` — a 32-byte AES-256-GCM key, base64-encoded
     (generate one with `openssl rand -base64 32`; this encrypts users' BYOK
     provider keys at rest — see `EncryptionService`). Losing/rotating this
     after users have connected a provider will make existing encrypted keys
     unreadable.
   - `NOTIFICATION_DISPATCH_SECRET` — any random string (e.g. `openssl rand
     -hex 32`). Required by `POST /notifications/dispatch` (checked against
     an `x-dispatch-secret` header) — see step 5 below for why this endpoint
     needs to exist at all on a free-tier host.
3. Deploy. Confirm `https://<your-service>.onrender.com/health` returns
   `{"status":"ok"}` once the build finishes.
4. Free tier note: the service spins down after ~15 minutes of no traffic;
   the first request after that has a ~30-60s cold-start delay while it
   spins back up. This is a known, accepted tradeoff of the free tier, not
   a bug.

## 4. Deploy apps/web to Vercel

1. In the Vercel dashboard: New Project, import the same GitHub repo.
   Vercel reads the root `vercel.json` automatically — leave the dashboard's
   "Root Directory" setting at its default (repo root); do **not** override
   it to `apps/web`, since `vercel.json`'s own `buildCommand`/`outputDirectory`
   already handle the nested layout.
2. Set env vars (Project Settings → Environment Variables):
   - `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` — same
     values as apps/api's `SUPABASE_URL`/`SUPABASE_ANON_KEY` from step 2.
   - `API_URL` — the Render URL from step 3 (e.g. `https://proof-os-api.onrender.com`,
     no trailing slash). This is server-only (never `NEXT_PUBLIC_`-prefixed)
     because every existing caller (`apps/web/src/lib/ring.ts` and the
     `"use server"` files under `apps/web/src/lib/actions/`) only ever calls
     it from server-side code, never the browser.
3. Deploy. Visit the assigned `*.vercel.app` URL signed out — you should see
   the new landing page (Task 5 of this plan), not an immediate redirect.
4. Go back to the Render dashboard (Environment tab for the `proof-os-api`
   service) and set `WEB_ORIGIN` to the real Vercel URL you now have (no
   trailing slash). Render redeploys automatically on env var changes —
   confirm the CORS check works by signing in from the deployed frontend
   afterward.

## 5. Keep notifications firing on a free-tier host

`apps/api` dispatches notifications (Verdict Drops, the Comeback Protocol,
the Monthly Proof Report) via an in-process `@nestjs/schedule` cron tick —
this works locally and on an always-on host, but **Render's free tier spins
the process down after ~15 minutes of no HTTP traffic, and a sleeping
process's in-process cron does not fire.** A user who doesn't hit the app
themselves would never get a Comeback Protocol message, which defeats the
point of that feature.

Fix: point a free external uptime-monitor (e.g. UptimeRobot, cron-job.org)
at `POST https://<your-service>.onrender.com/notifications/dispatch` every
~10 minutes, with header `x-dispatch-secret: <your NOTIFICATION_DISPATCH_SECRET
value>`. This both keeps the process awake and directly triggers dispatch,
so it works even if the in-process cron's own timing drifts across a
cold start.

## 6. Post-deploy smoke test

- Sign in via the deployed login page with a real email; confirm the magic
  link arrives and completing it lands you on `/onboarding` (fresh account)
  or `/` (existing account).
- If the callback silently fails or bounces to the wrong place, the first
  thing to check is item 5 under section 2 above (Redirect URLs) — this is
  the single most likely misconfiguration, and the one that has bitten this
  project before.
- Manually curl `POST /notifications/dispatch` with the correct header once
  to confirm it returns `{"sent":0,"failed":0}` (or similar) rather than a
  401 — that's this new endpoint's own configuration proving itself out.
