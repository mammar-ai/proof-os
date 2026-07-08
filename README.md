<div align="center">

# Proof OS

### Evidence over affirmations.

**A self-improvement system that rewards proof, not vanity.** Log your decisions *before* the outcome is known, grade yourself later — blind, against your own stated confidence — and build a calibration record no other product can give you. Every reward is a receipt.

[![CI](https://github.com/mammar-ai/proof-os/actions/workflows/ci.yml/badge.svg)](https://github.com/mammar-ai/proof-os/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-16e0b4.svg)](LICENSE)
![Next.js](https://img.shields.io/badge/Next.js-16-black?logo=next.js)
![NestJS](https://img.shields.io/badge/NestJS-11-ea2845?logo=nestjs)
![Supabase](https://img.shields.io/badge/Supabase-Postgres-3ecf8e?logo=supabase)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6?logo=typescript)
![pnpm](https://img.shields.io/badge/pnpm-workspace-f69220?logo=pnpm)

</div>

---

## Why Proof OS

Most self-improvement apps reward *showing up* — a streak for opening the app, a badge for reading a page. Proof OS rewards exactly one thing: **evidence of completed acts and well-calibrated judgment.**

You commit a decision and your confidence in it *before* you know how it turns out. Days or weeks later, the app pulls you back to grade what actually happened — with your original confidence **blurred**, so you can't flatter your past self. Over time this produces a **calibration record**: hard proof of how good a judge you actually are.

The reward layer is deliberately minimal and honest. There are no XP, levels, leagues, or purchasable anything. **Every celebratory moment carries non-nullable evidence.**

## Core concepts

| Concept | What it is |
| --- | --- |
| **The Ring** | One daily ring, closed only by a real act (a completed checklist, a logged habit, a recorded metric). A streak of *acts*, not attendance — with earned freezes, rest days, and one repair per 30 days. |
| **The Docket** | Your sealed decisions, surfaced when they're due for grading — with the original confidence hidden until you start grading. |
| **Judgment Rating** | A Brier-anchored Elo (starts at 1200; tiers: *Calibrating → Sound → Sharp → Shrewd → Master Operator → Oracle*). Never social, never for sale. |
| **The five moments** | The only expressive UI: Sealed Verdict, Week Card, Verdict Zero (onboarding), Receipts, and honest ghost/unlock states. |

### The Integrity Constitution

Six product laws the code is architected never to violate:

1. Nothing counts from opening or reading the app — only completed acts.
2. Money can never buy a ring day, a freeze, or a rating point.
3. Self-reported values never gate rewards (grading yourself harshly costs nothing).
4. A decision's confidence % and expected outcome are **immutable once sealed** (enforced at both the API and a Postgres trigger).
5. Every celebratory moment carries non-nullable evidence references.
6. Notifications only ever reference user-created artifacts — at most one push per day.

## Features

- 📓 **Decision Journal** — capture a decision, lock in a confidence %, and seal it (immutable).
- 🎯 **Blind grading + calibration** — grade outcomes without seeing your prior confidence; reveal to see how calibrated you were, with a "Blind Spot" card when you drop.
- 💍 **The Ring & streak engine** — pure, TDD'd domain logic for daily qualification, freezes, and repairs.
- 🧾 **Receipts** — an evidence-backed rewards ledger (personal records, 90-day highs, trend crossings) — silence when the data is sparse, by design.
- 🗓️ **Weekly Review & Week Cards** — an AI-conducted interview that composes a shareable, ink-on-paper card (1080×1350 PNG export).
- 🔑 **Bring-Your-Own-Key AI** — connect your own provider (Anthropic, OpenAI, Google/Gemini, OpenRouter, or any OpenAI-compatible endpoint). Keys are AES-256-GCM encrypted at rest and never leave the server. Every AI flow has a manual fallback.
- 🔔 **Notifications & trust** — quiet hours, per-trigger mutes, a permanent Integrity Constitution page, one-click JSON export, and full account deletion.
- 🎨 **Motion-rich UI** — a dark, glass-and-gradient design system built with Next.js App Router and Motion.

## Tech stack

- **Monorepo:** pnpm workspaces
- **Web** (`apps/web`): Next.js 16 (App Router), React 19, Tailwind CSS v4, Motion
- **API** (`apps/api`): NestJS 11
- **Domain core** (`packages/shared`): framework-free rating (Brier/Elo) and streak engines — the only home for that math
- **Data:** Supabase (Postgres, Row-Level Security, triggers, views)
- **AI:** BYOK multi-provider adapter layer

## Repository layout

```
proof-os/
├── apps/
│   ├── web/            # Next.js front end (port 3000)
│   └── api/            # NestJS service — Ring, grading, AI, notifications (port 3001)
├── packages/
│   └── shared/         # Pure rating + streak engines (CommonJS)
├── supabase/           # Local config + migrations
├── proof-os-schema.sql # Canonical Postgres schema (RLS, grants, triggers, seeds)
├── docs/               # Product docs, architecture, deployment guide, plans
├── render.yaml         # Render blueprint for apps/api
└── vercel is configured via apps/web/vercel.json
```

## Getting started

### Prerequisites

- **Node.js 22+** (required — `@supabase/supabase-js` needs a native `WebSocket`, available from Node 22)
- **pnpm** (via Corepack: `corepack enable`)
- **Docker** + the [Supabase CLI](https://supabase.com/docs/guides/local-development) (for the local database)

### 1. Install & start the database

```bash
git clone https://github.com/mammar-ai/proof-os.git
cd proof-os
corepack enable
pnpm install

# Start local Supabase (Postgres, Auth, Mailpit, Studio)
supabase start
# Note the API URL + anon/service_role keys it prints:
supabase status
```

The schema in `supabase/migrations` is applied automatically on `supabase start`. (`proof-os-schema.sql` is the canonical, human-readable copy of that schema.)

### 2. Configure environment variables

`apps/web/.env.local`:

```dotenv
NEXT_PUBLIC_SUPABASE_URL=<supabase status → API URL>
NEXT_PUBLIC_SUPABASE_ANON_KEY=<supabase status → anon key>
API_URL=http://localhost:3001
```

`apps/api/.env`:

```dotenv
SUPABASE_URL=<supabase status → API URL>
SUPABASE_ANON_KEY=<supabase status → anon key>
SUPABASE_SERVICE_ROLE_KEY=<supabase status → service_role key>
SUPABASE_JWT_SECRET=<supabase status → JWT secret>
PROVIDER_KEY_ENCRYPTION_KEY=<`openssl rand -base64 32`>
NOTIFICATION_DISPATCH_SECRET=<`openssl rand -hex 32`>
WEB_ORIGIN=http://localhost:3000
PORT=3001
```

> **AI is bring-your-own-key.** The server never ships a provider key — users connect their own from the in-app Settings screen. Optional push/email delivery (`VAPID_*`, `RESEND_*`) is documented in [`docs/deployment.md`](docs/deployment.md).

### 3. Run

```bash
# Terminal 1 — API
pnpm --filter @proof-os/api start:dev      # http://localhost:3001

# Terminal 2 — Web
pnpm --filter @proof-os/web dev            # http://localhost:3000
```

Sign in with any email — in local development the magic link is captured by **Mailpit** (open the URL from `supabase status`), not sent for real.

### Build & test

```bash
pnpm -r build      # typecheck + build every package
pnpm -r test       # run the full test suite
```

## Deployment

A from-scratch guide for deploying to **Vercel** (web) + **Render** (API) + a hosted **Supabase** project lives in [`docs/deployment.md`](docs/deployment.md), including every required environment variable.

## Project status

Proof OS is feature-complete across its original scope (evidence logging, the Ring, the Decision Journal, Judgment Rating, BYOK AI with interviews and insight mining, onboarding, receipts, notifications, and launch configuration). See [`docs/`](docs/) for the product requirements, experience design, AI architecture, and detailed implementation plans.

## Contributing

Contributions are welcome. This project values:

- **Test-driven development** — the rating and streak engines are pure and fully tested; keep new domain logic that way.
- **Honest design** — no mechanic may violate the Integrity Constitution above.
- **Verify against the real system** — this stack (Next.js 16, current Supabase, external LLM APIs) moves fast; test behavior against a live instance, not just assumptions.

Please open an issue to discuss substantial changes before submitting a PR. Run `pnpm -r build && pnpm -r test` before opening one.

## License

Released under the [MIT License](LICENSE).

---

<div align="center">
<sub>Built on one thesis: <b>evidence over affirmations.</b></sub>
</div>
