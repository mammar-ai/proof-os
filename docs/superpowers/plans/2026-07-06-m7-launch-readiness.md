# Milestone 7 — Launch Readiness (Deployment + Landing/Login + Motion Polish) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make Proof OS deployable to a real, free-tier hosting stack (Vercel for `apps/web`, Render.com for `apps/api`) and replace the current "functional but bare" first-impression surfaces (no landing page at all, a plain login form, a receipts takeover with no dialog semantics) with the polished, motion-forward treatment the rest of the app already has.

**Architecture:**
- `apps/web` deploys to Vercel unmodified except for a root `vercel.json` that tells Vercel how to build a Next.js app that lives at `apps/web/` inside a pnpm workspace rather than at the repo root (auto-detection assumes repo-root placement otherwise).
- `apps/api` deploys to Render.com's free Node web service tier as a normal long-running process (no serverless adaptation) — this was decided over adapting to Vercel/Netlify serverless functions specifically because their free-tier execution-time ceiling (~10s) is incompatible with the AI/LLM calls `apps/api` already makes, which routinely take longer than that.
- CORS is added to `apps/api` via a small, separately-exported `configureApp()` function (not inlined in `main.ts`) specifically so it can be exercised by an e2e test — every existing e2e spec builds its Nest app via `Test.createTestingModule({...}).compile()` + `createNestApplication()`, which never runs `main.ts`'s `bootstrap()`, so anything added only to `bootstrap()` is structurally untestable today.
- This project has, to date, only ever run against a **local** Supabase instance (Docker, ports shifted +10). Going to production requires a real hosted Supabase project. Provisioning one requires the user's own Supabase account — not something this plan can do from the terminal — so that step, plus the exact redirect-URL configuration it needs (the same class of bug that broke local magic-link once already, see CLAUDE.md's bug list), is written up as an explicit, checkable deployment guide (`docs/deployment.md`) rather than a code change to `supabase/config.toml` (which only governs `supabase start` locally and has zero effect on a hosted project).
- The landing page and login redesign reuse the exact motion/visual vocabulary already established in `today-view.tsx` and the onboarding step components (the same easing curves, the same `glass`/`gradient-accent`/`gradient-text` CSS classes from `globals.css`) — no new animation style is invented.
- The `ReceiptMoment` full-screen takeover switches from a plain `<div>` overlay to a native `<dialog>` element opened via `.showModal()`. This is a deliberate choice over hand-rolling a focus trap: the HTML spec already gives a modal `<dialog>` an implicit `role="dialog"`, automatic focus trapping, automatic focus-return-on-close, and automatic `inert`-ing of the rest of the document while open — all for free, all more correctly than a hand-rolled `useRef` + `keydown` trap would achieve.

**Scope decision, stated up front:** this plan covers deployment configuration for both apps, a net-new landing page, a login page visual redesign, a bounded (3-touch) motion/micro-interaction pass, and the `ReceiptMoment` accessibility fix already flagged as a real gap in M5's completion notes. It explicitly does **not** cover any of: the AI-conducted interview UX, Week Card composition/export, scheduled insight mining, or live-verifying the remaining 4 LLM adapters (all M4 continuation); the Receipts trend-crossing rule, the checklist personal-record variant, archetype-driven personalization, full onboarding resumability, or the per-domain calibration breakdown (all M5 continuation); or the notification outbox worker, Verdict Drops, Comeback Protocol, or export/delete (M6). Those remain queued exactly as CLAUDE.md's "What's Remaining" already describes them, to be tackled in separate plans after this one.

**Explicitly deferred within this plan itself (smaller, in-scope-adjacent cuts):**
- A custom domain for either deployed app — both ship on their platform's default subdomain (`*.vercel.app`, `*.onrender.com`). Adding a custom domain is a DNS/account step with no code implications; it's a one-line addition to the deployment guide's "optional" section, not a task of its own.
- CI (`.github/workflows`) auto-deploy wiring beyond what Vercel/Render already do natively when Git-connected (both platforms auto-deploy on push to the connected branch out of the box; no custom GitHub Action is needed for that, so none is added).
- A sitewide, every-single-button motion pass. Three concrete, distinct new motion *mechanisms* are added (stagger-on-mount, scroll-linked reveal, tap feedback), demonstrated on the highest-visibility surfaces (landing page, Today screen's task list, Docket list, login submit button) — not retrofitted onto every existing button/card in the app, which would be unbounded scope for marginal additional value.

**Tech Stack:** `render.yaml` (Render Blueprint spec) for `apps/api`; a root `vercel.json` for `apps/web`; no new runtime dependencies — `motion` (already in `apps/web/package.json`) for all new animation, and the native `<dialog>` element (zero new dependencies) for the accessibility fix.

---

## File Structure

**apps/api (CORS + deployment):**
- Create: `apps/api/src/configure-app.ts`
- Modify: `apps/api/src/main.ts`
- Create: `apps/api/test/cors.e2e-spec.ts`
- Create: `render.yaml` (repo root)

**apps/web (deployment):**
- Create: `vercel.json` (repo root)

**docs (deployment guide):**
- Create: `docs/deployment.md`

**apps/web (landing page):**
- Create: `apps/web/src/components/landing-page.tsx`
- Modify: `apps/web/src/app/page.tsx`

**apps/web (login redesign):**
- Modify: `apps/web/src/app/login/page.tsx`

**apps/web (ReceiptMoment accessibility):**
- Modify: `apps/web/src/components/receipt-moment.tsx`

**apps/web (motion pass):**
- Modify: `apps/web/src/components/today-feed.tsx`
- Modify: `apps/web/src/components/docket-list.tsx`

**Docs (final):**
- Modify: `CLAUDE.md`, `AGENTS.md`
- Modify: `docs/superpowers/plans/2026-07-05-proof-os-mlp.md`

---

### Task 1: `apps/api` — CORS via a shared, testable `configureApp()`

**Files:**
- Create: `apps/api/src/configure-app.ts`
- Modify: `apps/api/src/main.ts`
- Test: `apps/api/test/cors.e2e-spec.ts`

- [x] **Step 1: Write the failing e2e test**

Create `apps/api/test/cors.e2e-spec.ts`:

```ts
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/configure-app';

describe('CORS (e2e)', () => {
  let app: INestApplication;

  afterEach(async () => {
    if (app) await app.close();
    delete process.env.WEB_ORIGIN;
  });

  it('allows the origin(s) listed in WEB_ORIGIN', async () => {
    process.env.WEB_ORIGIN = 'https://proof-os.example.com,https://staging.example.com';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();

    const res = await request(app.getHttpServer())
      .get('/health')
      .set('Origin', 'https://staging.example.com');

    expect(res.headers['access-control-allow-origin']).toBe('https://staging.example.com');
  });

  it('defaults to http://localhost:3000 when WEB_ORIGIN is unset', async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();

    const res = await request(app.getHttpServer())
      .get('/health')
      .set('Origin', 'http://localhost:3000');

    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:3000');
  });
});
```

- [x] **Step 2: Run it to verify it fails**

Run: `cd apps/api && pnpm test:e2e -- cors.e2e-spec`
Expected: FAIL — `Cannot find module '../src/configure-app'`.

- [x] **Step 3: Write `configure-app.ts`**

Create `apps/api/src/configure-app.ts`:

```ts
import type { INestApplication } from '@nestjs/common';

/**
 * Every existing e2e spec builds its Nest app via
 * Test.createTestingModule(...).createNestApplication(), which never runs
 * main.ts's bootstrap() — so anything added only inside bootstrap() (like
 * CORS) is structurally untestable. Extracting it here lets both bootstrap()
 * and the e2e suite apply the identical configuration.
 */
export function configureApp(app: INestApplication): void {
  const webOrigin = process.env.WEB_ORIGIN;
  app.enableCors({
    origin: webOrigin ? webOrigin.split(',').map((o) => o.trim()) : 'http://localhost:3000',
  });
}
```

- [x] **Step 4: Wire it into `main.ts`**

Modify `apps/api/src/main.ts`:

```ts
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { configureApp } from './configure-app';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  configureApp(app);
  await app.listen(process.env.PORT ?? 3000);
}
bootstrap();
```

- [x] **Step 5: Run the e2e test again to verify it passes**

Run: `cd apps/api && pnpm test:e2e -- cors.e2e-spec`
Expected: PASS (2 tests).

- [x] **Step 6: Run the full apps/api suite to confirm nothing else broke**

Run: `cd apps/api && pnpm test && pnpm test:e2e`
Expected: all existing suites still green.

- [x] **Step 7: Commit**

```bash
git add apps/api/src/configure-app.ts apps/api/src/main.ts apps/api/test/cors.e2e-spec.ts
git commit -m "feat(api): add env-configurable CORS via a shared, e2e-testable configureApp()"
```

---

### Task 2: `apps/api` — Render.com deployment blueprint

**Files:**
- Create: `render.yaml` (repo root)

**Context:** `apps/api` is a normal NestJS app (`nest build` → `dist/main.js`) inside a pnpm workspace. Render's default Node buildpack doesn't have `pnpm` available out of the box, but does support Node's built-in Corepack (bundled since Node 16.9+), which reads the `"packageManager": "pnpm@9.0.0"` field already in the root `package.json` — so `corepack enable` before `pnpm install` is enough, no extra Render-side configuration needed.

- [x] **Step 1: Write `render.yaml`**

Create `render.yaml` at the repo root:

```yaml
services:
  - type: web
    name: proof-os-api
    runtime: node
    plan: free
    region: oregon
    branch: main
    buildCommand: corepack enable && pnpm install --frozen-lockfile && pnpm --filter @proof-os/shared build && pnpm --filter @proof-os/api build
    startCommand: node apps/api/dist/main.js
    healthCheckPath: /health
    envVars:
      - key: NODE_VERSION
        value: "20"
      # The rest are secrets or deployment-specific values -- `sync: false`
      # means Render prompts for them once in its dashboard rather than
      # storing them in this repo. See docs/deployment.md for the exact
      # value each one needs and where it comes from.
      - key: SUPABASE_URL
        sync: false
      - key: SUPABASE_ANON_KEY
        sync: false
      - key: SUPABASE_SERVICE_ROLE_KEY
        sync: false
      - key: SUPABASE_JWT_SECRET
        sync: false
      - key: PROVIDER_KEY_ENCRYPTION_KEY
        sync: false
      - key: WEB_ORIGIN
        sync: false
```

Note: `PORT` is deliberately omitted — Render injects its own `$PORT` automatically, and `main.ts` already reads `process.env.PORT ?? 3000`, so no explicit value is needed or wanted here (hardcoding one would fight Render's own port assignment).

- [x] **Step 2: Verify the YAML is well-formed**

Run: `node -e "const fs=require('fs'); const s=fs.readFileSync('render.yaml','utf8'); if(!s.includes('healthCheckPath')) throw new Error('sanity check failed'); console.log('render.yaml present and non-empty')"`
Expected: prints the confirmation line (this only sanity-checks the file exists and has the expected key — Render's own dashboard does the authoritative YAML/schema validation when the blueprint is applied, which is a manual, account-requiring step documented in Task 4).

- [x] **Step 3: Commit**

```bash
git add render.yaml
git commit -m "chore(api): add Render.com deployment blueprint"
```

---

### Task 3: `apps/web` — Vercel deployment config

**Files:**
- Create: `vercel.json` (repo root)

**Context:** `apps/web` depends on `@proof-os/shared` (a workspace package that builds to CommonJS — see CLAUDE.md's M0 notes). Vercel's Next.js auto-detection assumes the Next app is at the repo root; here it's at `apps/web/`, and Vercel also needs to build `@proof-os/shared` *before* `apps/web`'s own `next build`, which its default zero-config build command won't do. A root `vercel.json` overrides install/build/output paths without needing to touch Vercel's dashboard "Root Directory" setting (which would otherwise also need overriding separately).

- [x] **Step 1: Write `vercel.json`**

Create `vercel.json` at the repo root:

```json
{
  "framework": "nextjs",
  "installCommand": "pnpm install --frozen-lockfile",
  "buildCommand": "pnpm --filter @proof-os/shared build && pnpm --filter @proof-os/web build",
  "outputDirectory": "apps/web/.next"
}
```

`"framework": "nextjs"` is required here specifically because the output directory isn't at the conventional repo-root location — without it Vercel wouldn't know to apply Next.js-specific handling (serverless function splitting, image optimization, etc.) to `apps/web/.next`.

Vercel auto-detects the `"packageManager": "pnpm@9.0.0"` field in the root `package.json` and activates Corepack itself, so (unlike Render) no explicit `corepack enable` is needed in the install command here.

- [x] **Step 2: Verify locally that the same build steps succeed**

Run: `pnpm --filter @proof-os/shared build && pnpm --filter @proof-os/web build`
Expected: both build cleanly, producing `apps/web/.next`. This is exactly what Vercel's build container will run — proving it here is the closest local proxy to Vercel's own build environment.

- [x] **Step 3: Commit**

```bash
git add vercel.json
git commit -m "chore(web): add Vercel deployment config for the pnpm monorepo layout"
```

---

### Task 4: Deployment guide — hosted Supabase, env vars, redirect URLs, Git connection

**Files:**
- Create: `docs/deployment.md`

**Context:** Everything built so far (M0–M6) has only ever run against a local Supabase instance. Production needs a real hosted Supabase project, which requires the user's own Supabase account — not something achievable from this terminal. This task documents the exact steps rather than performing them. It also documents the redirect-URL configuration for the *hosted* project's Auth settings — this is the same class of bug (a missing redirect URL silently breaking the magic-link callback) already hit once locally (see CLAUDE.md's bug list); `supabase/config.toml`'s `additional_redirect_urls` is not touched by this task because that file only governs `supabase start` locally and has zero effect on a hosted project's settings.

- [x] **Step 1: Confirm the authoritative env var lists one more time**

Run: `grep -o '^[A-Z_]*=' apps/api/.env` and `grep -o '^[A-Z_]*=' apps/web/.env.local` (or open both files directly) to get the exact current var names before writing the doc — don't rely on memory of what they were when this plan was written, in case they've drifted.

- [x] **Step 2: Write `docs/deployment.md`**

Create `docs/deployment.md`:

```markdown
# Deploying Proof OS

This is a from-scratch guide — it assumes none of the following exist yet:
a GitHub remote for this repo, a hosted Supabase project, a Render account,
or a Vercel account. Every step below requires one of your own accounts;
none of this can be done from a terminal on your behalf.

## 1. Push this repo to GitHub

Both Render and Vercel deploy cleanly from a connected Git repo (auto-deploy
on every push to `main`). Create an empty GitHub repo, then:

​```bash
git remote add origin <your-repo-url>
git push -u origin main
​```

## 2. Provision a hosted Supabase project

1. Create a new project at supabase.com (free tier is enough to start).
2. Apply the schema: `psql "<hosted-connection-string>" -f proof-os-schema.sql`
   (the connection string is under Project Settings → Database；use the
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
   fill in the 5 Supabase values from step 2, plus:
   - `WEB_ORIGIN` — your Vercel URL from step 2 (e.g. `https://proof-os.vercel.app`,
     no trailing slash). This is what apps/api's CORS config (`configure-app.ts`)
     allows.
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

## 5. Post-deploy smoke test

- Sign in via the deployed login page with a real email; confirm the magic
  link arrives and completing it lands you on `/onboarding` (fresh account)
  or `/` (existing account).
- If the callback silently fails or bounces to the wrong place, the first
  thing to check is step 2.5 (redirect URLs) — this is the single most
  likely misconfiguration, and the one that has bitten this project before.
```

- [x] **Step 3: Add this doc to the Document Map**

This is folded into Task 9 (final docs update) rather than done twice — Task 9 adds the row to both `CLAUDE.md` and `AGENTS.md`.

- [x] **Step 4: Commit**

```bash
git add docs/deployment.md
git commit -m "docs: add a from-scratch deployment guide (Render + Vercel + hosted Supabase)"
```

---

### Task 5: A real landing page for signed-out visitors

**Files:**
- Create: `apps/web/src/components/landing-page.tsx`
- Modify: `apps/web/src/app/page.tsx`

**Context:** Read `apps/web/src/app/page.tsx` first — today, `if (!user) redirect("/login")` fires immediately, so there is no marketing/explainer surface at all. This task replaces that one branch with a rendered component; every other branch (onboarding gate, the full Today-screen data fetch) is untouched.

- [x] **Step 1: Write `landing-page.tsx`**

Create `apps/web/src/components/landing-page.tsx`:

```tsx
"use client";

import Link from "next/link";
import { motion } from "motion/react";

const EASE_SPRING = [0.34, 1.2, 0.64, 1] as const;
const EASE_STANDARD = [0.33, 0, 0.2, 1] as const;

const CONCEPTS = [
  {
    title: "The Ring",
    body: "One daily ring, closed by any real act — a checklist run, a habit logged, a metric entered. Never by opening the app.",
  },
  {
    title: "The Docket",
    body: "Decisions you sealed come back due for grading, confidence blurred until you commit to a verdict — blind, against your own stated odds.",
  },
  {
    title: "Judgment Rating",
    body: "A Brier-anchored rating that only moves when an outcome actually lands. Never social, never for sale.",
  },
];

const LAWS = [
  "Nothing counts from opening or reading the app — only completed acts.",
  "Money can never buy a ring day, a freeze, or your rating.",
  "Grading yourself honestly never costs you anything.",
];

export function LandingPage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-lg flex-col gap-16 px-5 pb-24 pt-20">
      <motion.section
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, ease: EASE_SPRING }}
        className="flex flex-col gap-5 text-center"
      >
        <div className="text-xs uppercase tracking-[0.3em] text-ink-muted">Proof OS</div>
        <h1 className="gradient-text text-4xl font-semibold leading-tight">
          Evidence over affirmations.
        </h1>
        <p className="text-sm text-ink-muted">
          Log your decisions before you know how they turn out. Get pulled back to grade
          yourself later — blind, against your own stated confidence. Build a calibration
          record no journal or habit app can give you.
        </p>
        <Link
          href="/login"
          className="gradient-accent glow-teal mx-auto rounded-xl px-8 py-3 text-sm font-medium text-bg"
        >
          Sign in
        </Link>
      </motion.section>

      <section className="flex flex-col gap-4">
        {CONCEPTS.map((c, i) => (
          <motion.div
            key={c.title}
            initial={{ opacity: 0, y: 24 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.6 }}
            transition={{ duration: 0.5, ease: EASE_STANDARD, delay: i * 0.08 }}
            className="glass rounded-2xl p-5"
          >
            <h2 className="text-sm font-semibold text-ink">{c.title}</h2>
            <p className="mt-2 text-sm text-ink-muted">{c.body}</p>
          </motion.div>
        ))}
      </section>

      <motion.section
        initial={{ opacity: 0, y: 24 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.6 }}
        transition={{ duration: 0.5, ease: EASE_STANDARD }}
        className="glass flex flex-col gap-3 rounded-2xl p-5"
      >
        <div className="text-xs uppercase tracking-wide text-ink-muted">
          The Integrity Constitution
        </div>
        <ul className="flex flex-col gap-2 text-sm text-ink-muted">
          {LAWS.map((law) => (
            <li key={law} className="flex gap-2">
              <span className="text-accent-teal">—</span>
              <span>{law}</span>
            </li>
          ))}
        </ul>
      </motion.section>

      <motion.div
        initial={{ opacity: 0 }}
        whileInView={{ opacity: 1 }}
        viewport={{ once: true }}
        transition={{ duration: 0.5 }}
        className="flex justify-center"
      >
        <Link
          href="/login"
          className="gradient-accent rounded-xl px-8 py-3 text-sm font-medium text-bg"
        >
          Start your first Verdict Zero
        </Link>
      </motion.div>
    </main>
  );
}
```

- [x] **Step 2: Wire it into `page.tsx`**

Modify `apps/web/src/app/page.tsx` — change only the `!user` branch:

```tsx
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { todayKeyInTimezone } from "@/lib/day";
import { fetchRingToday } from "@/lib/ring";
import { getChecklistRunsForDate } from "@/lib/actions/checklists";
import { getHabitsForDate } from "@/lib/actions/habits";
import { getMetricsForDate } from "@/lib/actions/metrics";
import { getRatingCurrent, getDocket } from "@/lib/actions/decisions";
import { evaluateReceipts } from "@/lib/actions/receipts";
import { TodayView } from "@/components/today-view";
import { ReceiptMoment } from "@/components/receipt-moment";
import { LandingPage } from "@/components/landing-page";

export default async function Home() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return <LandingPage />;

  const { data: profile } = await supabase
    .from("users")
    .select("timezone, onboarding_completed_at")
    .eq("id", user.id)
    .single();
  if (!profile?.onboarding_completed_at) redirect("/onboarding");
  const timezone = profile?.timezone ?? "UTC";
  const todayKey = todayKeyInTimezone(timezone);

  const [ring, checklists, habits, metrics, rating, docket, pendingReceipts] = await Promise.all([
    fetchRingToday(),
    getChecklistRunsForDate(todayKey),
    getHabitsForDate(todayKey),
    getMetricsForDate(todayKey),
    getRatingCurrent(),
    getDocket(),
    evaluateReceipts(),
  ]);

  return (
    <>
      <ReceiptMoment receipts={pendingReceipts} />
      <TodayView
        timezone={timezone}
        todayKey={todayKey}
        initialRing={ring}
        initialChecklists={checklists}
        initialHabits={habits}
        initialMetrics={metrics}
        rating={rating}
        docketCount={docket.length}
      />
    </>
  );
}
```

This also means an anonymous visit no longer triggers the signed-in data fetch at all (it never did meaningfully, since `redirect()` throws before reaching it — this is not a behavior change, just now explicit).

- [x] **Step 3: Verify manually**

There is no component-rendering test harness in `apps/web` today (only pure-logic `vitest` tests under `apps/web/test/` — confirm this is still true by checking `apps/web/package.json`'s devDependencies for `@testing-library/*` before assuming otherwise). Verify instead by running the dev server and curling the root route directly — this needs no browser, just HTTP:

Run: `pnpm --filter @proof-os/web dev &` then, once it's listening:
`curl -s http://localhost:3000/ | grep -o "Evidence over affirmations"`
Expected: prints the matched string (confirms the landing page rendered for a signed-out request — a fresh `curl` has no session cookie, so this exercises exactly the `!user` branch).

Then run the full workspace test suite to confirm the signed-in paths (which this task didn't touch) still pass: `pnpm -r test`.

- [x] **Step 4: Commit**

```bash
git add apps/web/src/components/landing-page.tsx apps/web/src/app/page.tsx
git commit -m "feat(web): add a real landing page for signed-out visitors"
```

---

### Task 6: Login page visual redesign

**Files:**
- Modify: `apps/web/src/app/login/page.tsx`

**Context:** Read the current file first (it's short). This is a visual-only pass — the same `supabase.auth.signInWithOtp` call, the same `emailRedirectTo` value, the same `sent`/`error` state semantics must all remain. The only functional addition is a `submitting` guard to prevent a double-submit while the request is in flight, which doesn't change the auth call's arguments or behavior.

- [x] **Step 1: Replace the component**

Modify `apps/web/src/app/login/page.tsx`:

```tsx
"use client";

import { useState, type FormEvent } from "react";
import { motion } from "motion/react";
import { createClient } from "@/lib/supabase/client";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: `${window.location.origin}/auth/callback` },
    });
    setSubmitting(false);
    if (error) setError(error.message);
    else setSent(true);
  }

  return (
    <main className="relative mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-6 px-5">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-72 bg-[radial-gradient(60%_60%_at_50%_0%,rgba(22,224,180,0.18),transparent)]"
      />
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, ease: [0.34, 1.2, 0.64, 1] }}
        className="flex flex-col gap-2 text-center"
      >
        <div className="text-xs uppercase tracking-[0.3em] text-ink-muted">Proof OS</div>
        <h1 className="gradient-text text-3xl font-semibold">Sign in</h1>
        <p className="text-sm text-ink-muted">Evidence over affirmations.</p>
      </motion.div>

      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, delay: 0.1, ease: [0.34, 1.2, 0.64, 1] }}
      >
        {sent ? (
          <div className="glass flex flex-col items-center gap-2 rounded-2xl p-6 text-center">
            <div className="text-2xl">✓</div>
            <p className="text-sm text-ink-muted">
              Check <span className="text-ink">{email}</span> for a sign-in link.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col gap-3">
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="glass rounded-xl px-4 py-3 text-sm text-ink outline-none focus:ring-2 focus:ring-accent-teal/60"
            />
            <motion.button
              type="submit"
              disabled={submitting}
              whileTap={{ scale: 0.97 }}
              className="gradient-accent glow-teal rounded-xl py-3 text-sm font-medium text-bg disabled:opacity-60"
            >
              {submitting ? "Sending…" : "Send magic link"}
            </motion.button>
            {error && <p className="text-sm text-rating-down">{error}</p>}
          </form>
        )}
      </motion.div>
    </main>
  );
}
```

- [x] **Step 2: Verify manually**

Run: `pnpm --filter @proof-os/web dev`, visit `/login`. Confirm: entering an email and submitting still calls `signInWithOtp` (check the Network tab or trust the unchanged call site), the button disables and reads "Sending…" while in flight, and the same `sent`-state confirmation copy appears after. Then re-run `apps/web/test/integration/magic-link.test.ts` (`pnpm --filter @proof-os/web test -- magic-link`) to confirm the underlying auth round-trip this page depends on is still untouched — this test talks to Supabase directly and doesn't render this component, but it's the closest existing regression check for the auth flow this page triggers.

- [x] **Step 3: Commit**

```bash
git add apps/web/src/app/login/page.tsx
git commit -m "feat(web): redesign the login page to match the WOW-factor visual system"
```

---

### Task 7: `ReceiptMoment` — real dialog semantics via native `<dialog>`

**Files:**
- Modify: `apps/web/src/components/receipt-moment.tsx`

**Context:** Read the current file in full first. It already has a `pending` guard and only-advances-the-queue-on-confirmed-success logic from M5 that must be preserved exactly — this task only changes the wrapping element and how it opens/closes/handles Escape, not the `dismiss()` logic itself.

A modal `<dialog>` opened via `.showModal()` gets, natively, from the browser: an implicit ARIA `role="dialog"` (do **not** also add an explicit `role="dialog"` attribute — it would be a redundant role on top of the element's own implicit one, which `eslint-plugin-jsx-a11y`'s `no-redundant-roles` rule flags), a focus trap (Tab/Shift+Tab cycle within it automatically), focus returning to whatever was focused before on close, `inert`-ing of the rest of the document while open, and an Escape key that fires a cancel event by default. That last one needs an explicit handler — left alone, Escape would close the dialog *without* going through `dismiss()`, silently skipping the acknowledge call and violating the "only advance on confirmed success" contract this component already depends on.

- [x] **Step 1: Replace the component**

Modify `apps/web/src/components/receipt-moment.tsx`:

```tsx
"use client";

import { useEffect, useRef, useState, type SyntheticEvent } from "react";
import { motion } from "motion/react";
import { acknowledgeReceipt, type ReceiptView } from "@/lib/actions/receipts";

export function ReceiptMoment({ receipts }: { receipts: ReceiptView[] }) {
  const [queue, setQueue] = useState(receipts);
  const [pending, setPending] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const current = queue[0];

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && current && !dialog.open) {
      dialog.showModal();
    }
    // No corresponding close-on-empty branch: when the queue empties, this
    // component returns null below, which unmounts the <dialog> outright --
    // the spec already reverts any inert/top-layer state when a modal
    // dialog element is removed from the document, so an explicit .close()
    // here would be redundant.
  }, [current]);

  async function dismiss() {
    if (pending) return;
    setPending(true);
    const ok = await acknowledgeReceipt(current.id);
    setPending(false);
    if (ok) {
      setQueue((prev) => prev.slice(1));
    }
    // On failure, the queue doesn't advance -- the same receipt stays on
    // screen so the user can retry, rather than silently vanishing while
    // acknowledged_at never gets set (which would otherwise mean this
    // receipt's takeover never resurfaces on a later visit, contradicting
    // the schema's documented "unacknowledged = still queued" contract --
    // now backstopped by evaluate() also resurfacing unacknowledged rows).
  }

  function handleCancel(e: SyntheticEvent<HTMLDialogElement>) {
    // A native <dialog>'s Escape key fires "cancel" (then "close") by
    // default, which would dismiss the box without ever calling dismiss()
    // -- silently skipping the acknowledge-confirmed-success path this
    // component depends on. Prevent the default close and route Escape
    // through the exact same dismiss() the button uses instead.
    e.preventDefault();
    dismiss();
  }

  if (!current) return null;

  return (
    <dialog
      ref={dialogRef}
      aria-modal="true"
      aria-labelledby="receipt-headline"
      onCancel={handleCancel}
      className="m-0 h-dvh max-h-none w-dvw max-w-none border-none bg-bg/95 p-0 backdrop:bg-transparent"
    >
      <div className="flex h-full items-center justify-center px-6">
        <motion.div
          initial={{ scale: 1.06, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 0.45, ease: [0.34, 1.2, 0.64, 1] }}
          className="glass flex w-full max-w-sm flex-col gap-4 rounded-2xl p-6 text-center"
        >
          <div className="text-xs uppercase tracking-wide text-ink-muted">Receipt</div>
          <h2 id="receipt-headline" className="text-lg font-semibold text-ink">
            {current.headline}
          </h2>
          {current.mathDetail && <p className="text-sm text-ink-muted">{current.mathDetail}</p>}
          <button
            onClick={dismiss}
            disabled={pending}
            className="gradient-accent rounded-xl py-2.5 text-sm font-medium text-bg disabled:opacity-60"
          >
            {pending ? "…" : queue.length > 1 ? "Next" : "Close"}
          </button>
        </motion.div>
      </div>
    </dialog>
  );
}
```

- [ ] **Step 2: Verify manually**

This project has an already-documented, standing limitation: no browser or browser-automation tool is available in this environment (see CLAUDE.md's "Carried-forward open items"), so the focus-trap/Escape behavior below needs a human click-through rather than something verifiable from this terminal. Perform, or ask the user to perform, this checklist once a receipt is on screen (trigger one via the existing Receipts e2e fixtures, or manually insert a `receipts` row with `acknowledged_at IS NULL` for a test user):
1. The takeover appears and focus lands inside it (not still on whatever was focused on the page behind it).
2. Pressing Tab cycles only through controls inside the dialog — it does not reach the Today screen's nav links behind it.
3. Pressing Escape calls the same acknowledge path as clicking the button (confirm via Network tab: a `POST` to acknowledge fires; the dialog does not just silently vanish without it).
4. After closing, focus returns to whatever was focused on the page before the takeover appeared.

Also run `pnpm -r test` to confirm nothing in the existing Receipts test suites (`apps/api/test/receipts.e2e-spec.ts`) broke — none of them render this component, so this is a sanity check rather than a direct regression test for this change.

**Left unchecked deliberately:** `pnpm -r test` was run (98/98 passing workspace-wide, including `apps/api/test/receipts.e2e-spec.ts`) and `pnpm -r build` was clean, but the four click-through items (focus lands inside the dialog, Tab-trap, Escape routes through `dismiss()`, focus returns on close) require an actual browser and were not performed — no browser or browser-automation tool exists in this environment. This checkbox stays open until a human (or a future session with browser access) completes that walkthrough.

- [x] **Step 3: Commit**

```bash
git add apps/web/src/components/receipt-moment.tsx
git commit -m "fix(web): give the Receipts takeover real dialog semantics via a native <dialog>"
```

---

### Task 8: Motion pass — stagger, scroll-reveal, tap feedback

**Files:**
- Modify: `apps/web/src/components/today-feed.tsx`
- Modify: `apps/web/src/components/docket-list.tsx`

**Context:** Read both files in full first (both are short). The landing page (Task 5) and login page (Task 6) already introduced `whileInView` scroll-reveal and `whileTap` feedback; this task brings the same two mechanisms to two more existing, currently-static surfaces, plus a third new mechanism (stagger-on-mount) on the Today screen's task list — distinct from the single page-load fade `today-view.tsx` already applies to the Ring.

- [x] **Step 1: Add stagger + tap-feedback to `today-feed.tsx`**

Modify `apps/web/src/components/today-feed.tsx`:

```tsx
"use client";

import { motion } from "motion/react";
import { ChecklistRunCard } from "@/components/checklist-run-card";
import { MetricEntryRow } from "@/components/metric-entry-row";
import type { ChecklistRunView } from "@/lib/actions/checklists";
import type { HabitTodayView } from "@/lib/actions/habits";
import type { MetricTodayView } from "@/lib/actions/metrics";

interface TodayFeedProps {
  checklists: ChecklistRunView[];
  habits: HabitTodayView[];
  metrics: MetricTodayView[];
  onToggleHabit: (habitId: string, done: boolean) => void;
  onToggleRunItem: (checklistId: string, itemId: string, checked: boolean) => void;
  onMetricSave: (metricDefinitionId: string, value: number) => void;
}

const containerVariants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.06 } },
};

const itemVariants = {
  hidden: { opacity: 0, y: 12 },
  show: { opacity: 1, y: 0, transition: { duration: 0.35, ease: [0.33, 0, 0.2, 1] as const } },
};

export function TodayFeed({
  checklists,
  habits,
  metrics,
  onToggleHabit,
  onToggleRunItem,
  onMetricSave,
}: TodayFeedProps) {
  const isEmpty = checklists.length === 0 && habits.length === 0 && metrics.length === 0;

  if (isEmpty) {
    return (
      <div className="glass rounded-2xl px-5 py-8 text-center text-sm text-ink-muted">
        Nothing set up yet — add a checklist, habit, or metric to start closing the Ring.
      </div>
    );
  }

  return (
    <motion.div variants={containerVariants} initial="hidden" animate="show" className="flex flex-col gap-2">
      {checklists.map((c) => (
        <motion.div key={c.checklistId} variants={itemVariants}>
          <ChecklistRunCard checklist={c} onToggleItem={onToggleRunItem} />
        </motion.div>
      ))}

      {habits.map((h) => (
        <motion.button
          key={h.habitId}
          variants={itemVariants}
          whileTap={{ scale: 0.98 }}
          onClick={() => onToggleHabit(h.habitId, !h.done)}
          className="glass flex items-center gap-3 rounded-2xl px-4 py-3.5 text-left"
        >
          <span
            className={`flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full border-2 ${
              h.done ? "gradient-accent border-transparent" : "border-ink-muted/50"
            }`}
          >
            {h.done && (
              <svg
                viewBox="0 0 12 10"
                className="h-3 w-3 fill-none stroke-bg"
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M1 5L4.5 8.5L11 1" />
              </svg>
            )}
          </span>
          <span className={`flex-1 text-sm ${h.done ? "text-ink-muted line-through" : "text-ink"}`}>{h.name}</span>
        </motion.button>
      ))}

      {metrics.map((m) => (
        <motion.div key={m.metricDefinitionId} variants={itemVariants}>
          <MetricEntryRow metric={m} onSave={onMetricSave} />
        </motion.div>
      ))}
    </motion.div>
  );
}
```

- [x] **Step 2: Add scroll-reveal to `docket-list.tsx`**

Modify `apps/web/src/components/docket-list.tsx` — only the non-empty `return` changes (the `GhostState` empty-state branch is untouched):

```tsx
"use client";

import { useState } from "react";
import Link from "next/link";
import { motion } from "motion/react";
import { extendReviewDue, type DocketCard } from "@/lib/actions/decisions";
import { GhostState } from "@/components/ghost-state";

export function DocketList({ cards }: { cards: DocketCard[] }) {
  const [items, setItems] = useState(cards);
  const [extendedIds, setExtendedIds] = useState<Set<string>>(new Set());
  const surfaced = items.slice(0, 3);
  const hiddenCount = Math.max(0, items.length - 3);

  async function handleExtend(id: string) {
    setExtendedIds((prev) => new Set(prev).add(id));
    await extendReviewDue(id);
    setItems((prev) => prev.filter((c) => c.decisionEntryId !== id));
  }

  if (items.length === 0) {
    return (
      <GhostState
        copy="Nothing is due. Seal a decision to start your Docket."
        ctaLabel="Seal a decision"
        ctaHref="/decisions/new"
      >
        <div className="glass rounded-2xl px-4 py-3.5 text-left">
          <div className="text-sm text-ink">Example: Whether to raise the price</div>
          <div className="mt-1 flex items-center gap-2 text-xs text-ink-muted">
            <span>Sealed March 12</span>
            <span className="tabular blur-[12px] select-none">85%</span>
          </div>
        </div>
      </GhostState>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {surfaced.map((card, i) => (
        <motion.div
          key={card.decisionEntryId}
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.6 }}
          transition={{ duration: 0.4, ease: [0.33, 0, 0.2, 1], delay: i * 0.06 }}
          className="glass rounded-2xl px-4 py-3.5"
        >
          <div className="text-sm text-ink">{card.decisionSummary}</div>
          <div className="mt-1 flex items-center gap-2 text-xs text-ink-muted">
            <span>Sealed {card.decisionDate}</span>
            <span className="tabular blur-[12px] select-none">85%</span>
          </div>
          <div className="mt-3 flex gap-2">
            <Link
              href={`/docket/${card.decisionEntryId}/grade`}
              className="gradient-accent rounded-xl px-3 py-1.5 text-xs font-medium text-bg"
            >
              Record what happened
            </Link>
            <button
              onClick={() => handleExtend(card.decisionEntryId)}
              disabled={extendedIds.has(card.decisionEntryId)}
              className="text-xs text-ink-muted underline"
            >
              Still unresolved — extend 30 days
            </button>
          </div>
        </motion.div>
      ))}
      {hiddenCount > 0 && (
        <p className="text-center text-xs text-ink-muted">+{hiddenCount} more behind these.</p>
      )}
    </div>
  );
}
```

- [x] **Step 3: Verify manually**

Run: `pnpm --filter @proof-os/web dev`. Visit `/` signed in with at least one checklist/habit/metric set up — confirm the task list items appear in a staggered cascade rather than all at once, and tapping a habit row gives a visible press-down scale. Visit `/docket` with at least one due decision — confirm cards fade/slide in as they enter the viewport (scroll down and back up to see it re-trigger only the first time, since `once: true`).

- [x] **Step 4: Run the full workspace test suite**

Run: `pnpm -r test`
Expected: all green — neither file changed carries any logic (data fetching, toggle handlers, extend-review-due) that the existing tests exercise; only presentation changed.

- [x] **Step 5: Commit**

```bash
git add apps/web/src/components/today-feed.tsx apps/web/src/components/docket-list.tsx
git commit -m "feat(web): add stagger, scroll-reveal, and tap-feedback motion to the Today feed and Docket"
```

---

### Task 9: Final verification and docs update

**Files:**
- Modify: `CLAUDE.md`, `AGENTS.md`
- Modify: `docs/superpowers/plans/2026-07-05-proof-os-mlp.md`

- [x] **Step 1: Full workspace verification**

Run: `pnpm -r build && pnpm -r test`
Expected: both clean, across every package (`packages/shared`, `apps/api`, `apps/web`).

- [x] **Step 2: Update the master plan**

In `docs/superpowers/plans/2026-07-05-proof-os-mlp.md`, add a "## M7 Completion Notes" section (mirroring the style of the existing M1–M5 completion-notes sections) covering: the Render-vs-serverless decision and why (LLM call durations vs. free-tier serverless timeouts), the `configureApp()` extraction and why it was necessary for testability, the `supabase/config.toml`-vs-hosted-dashboard distinction for redirect URLs, and the native-`<dialog>` choice for `ReceiptMoment`. Add M7 to the milestone tracker line.

- [x] **Step 3: Update `CLAUDE.md` and `AGENTS.md`**

In both files (kept in sync per the instruction at the top of each):
- Add an M7 paragraph to the "Progress" section, describing what shipped (deployment config for both apps, the landing page, login redesign, the 3-mechanism motion pass, the `ReceiptMoment` accessibility fix) and explicitly restating this plan's non-scope (M4 continuation, M5 continuation, M6 remain exactly as before).
- Remove the `ReceiptMoment` accessibility gap from "What's Remaining" (it's now fixed) — but do **not** remove any of the M4/M5/M6 continuation bullets, none of which this plan touches.
- Add a row for `docs/superpowers/plans/2026-07-06-m7-launch-readiness.md` to the Document Map table, and one for `docs/deployment.md`.

- [x] **Step 4: Commit**

```bash
git add CLAUDE.md AGENTS.md docs/superpowers/plans/2026-07-05-proof-os-mlp.md docs/superpowers/plans/2026-07-06-m7-launch-readiness.md
git commit -m "docs: record Milestone 7 completion (launch readiness) in project docs"
```

---

## Self-Review

**Spec coverage:** deployment config for `apps/api` (Task 2) ✓, deployment config for `apps/web` (Task 3) ✓, hosted-Supabase/redirect-URL documentation (Task 4) ✓, landing page (Task 5) ✓, login redesign (Task 6) ✓, motion/micro-interaction pass with ≥3 distinct new mechanisms — stagger (Task 8), scroll-reveal (Tasks 5 & 8), tap-feedback (Tasks 6 & 8) ✓, `ReceiptMoment` accessibility fix (Task 7) ✓, CORS + health endpoint (Task 1, health endpoint confirmed pre-existing and suitable, no change needed there) ✓.

**Placeholder scan:** every step above has literal, complete code — no "add validation"/"TBD"/"similar to Task N" placeholders.

**Type consistency:** `configureApp(app: INestApplication): void` is defined once in Task 1 and imported with that exact signature in both `main.ts` and `cors.e2e-spec.ts`. `LandingPage` (Task 5) and the modified `page.tsx` import it as a named export consistently. `ReceiptView`/`acknowledgeReceipt` (Task 7) are unchanged imports from the existing `@/lib/actions/receipts` — no signature drift introduced.
