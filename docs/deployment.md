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

1. In the Vercel dashboard: New Project, import the same GitHub repo. **Set the
   "Root Directory" to `apps/web`** (Settings → General → Root Directory).
   Vercel then reads `apps/web/vercel.json`, whose `buildCommand` builds the
   shared workspace package before the Next.js app (it's consumed as built
   `dist`, and `next.config.ts` does not transpile it from source). Do **not**
   leave Root Directory at the repo root: Vercel's Next.js detection looks for
   `next` in the root-directory `package.json`, which the workspace root does
   not have, and the build fails with "No Next.js version detected" (this is a
   real failure that happened once — the earlier root-`vercel.json` approach was
   wrong and has been removed).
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

## 6. Enable real push + email notifications (optional)

Notifications are produced and queued regardless of these vars, but actual
**delivery** needs a push keypair and an email provider. With none set,
`RealNotificationSender` fails each send gracefully (returns `{ ok: false }`,
never throws — the dispatcher's retry/audit bookkeeping handles it), so the
app is fully functional; users just won't receive pushes/emails until you do
this. Set these in the Render dashboard (apps/api) unless noted otherwise:

- `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` — a Web Push keypair, **no account
  needed**. Generate once with `npx web-push generate-vapid-keys` and paste the
  two values. These sign push messages so browsers accept them (see
  `WebPushSender`, which skips sending entirely if either is unset).
- `NEXT_PUBLIC_VAPID_PUBLIC_KEY` — set this on **Vercel** (apps/web), to the
  **same value** as `VAPID_PUBLIC_KEY`. It must be `NEXT_PUBLIC_`-prefixed
  because the browser's `PushManager.subscribe` reads it client-side (see
  `push-opt-in.tsx`); the private key never leaves apps/api.
- `RESEND_API_KEY` — requires a free [Resend](https://resend.com) account.
  Used by `ResendEmailSender` for the email-channel notifications (the Monthly
  Proof Report); unset → email sends fail gracefully, same as above.
- `RESEND_FROM_ADDRESS` — the `From:` address (e.g. `Proof OS
  <notifications@yourdomain.com>`). Requires verifying a sending domain in
  Resend, or use their shared testing domain (`onboarding@resend.dev`) for a
  low-volume start.

Dev-only, **never needed in production**: the five `TEST_GEMINI_API_KEY`,
`TEST_ANTHROPIC_API_KEY`, `TEST_OPENAI_API_KEY`, `TEST_OPENROUTER_API_KEY`, and
`TEST_CUSTOM_ENDPOINT_API_KEY` (+ `TEST_CUSTOM_ENDPOINT_BASE_URL`,
`TEST_OPENROUTER_MODEL`, `TEST_CUSTOM_ENDPOINT_MODEL`) variables only ever gate
the adapters' live e2e tests locally — leave them entirely unset on Render and
Vercel. Users bring their own provider keys through the app's Settings screen
(encrypted at rest via `PROVIDER_KEY_ENCRYPTION_KEY`); the server never needs a
provider key of its own.

## 7. Post-deploy smoke test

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
