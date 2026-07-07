# Proof OS MLP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the Proof OS Minimum Lovable Product — evidence-based self-improvement with a minimal reward core (the Ring, the Docket, Judgment Rating), five expressive moments, and BYOK multi-provider AI — per `docs/superpowers/specs/2026-07-05-proof-os-redesign-design.md`.

**Architecture:** pnpm monorepo — NestJS API (`apps/api`) + Next.js web app (`apps/web`) + shared pure-TypeScript domain engines (`packages/shared`) — on Supabase Postgres (schema in `proof-os-schema.sql`, RLS + Data API grants enforced). All reward math (rating, streak) lives in `packages/shared` as pure, exhaustively-tested functions; owner-CRUD tables are written directly from `apps/web` via Server Actions (user-scoped Supabase client, RLS-enforced); owner-READ system-computed tables (Ring, Rating, Receipts) are written only by `apps/api` using the service-role key. The web app's actual visual system is the WOW-factor style built in `apps/web/src/app/globals.css` (rich motion, gradient accent, glass cards) — this supersedes the calm-ledger system originally specified in `proof-os-experience-design.md` §2/§2.6; see that doc's amendment. AI calls go through a provider adapter (`proof-os-ai-architecture.md`) using each user's own encrypted key — not yet implemented (M4).

**Tech Stack:** TypeScript, pnpm workspaces, NestJS 11, Next.js 16 (App Router), React 19, Supabase (Postgres + Auth via `@supabase/ssr` + `@supabase/supabase-js`), Vitest (`packages/shared`, `apps/web`), Jest (`apps/api`), `motion` (Framer Motion) for animation, `jsonwebtoken` for JWT verification, `date-fns`. `zod` is planned for M4's AI extraction validation, not yet added.

---

## How to Continue (read this first, agent)

1. Read `CLAUDE.md` at repo root, then the spec, then this plan.
2. Find the **first unchecked checkbox** below. That is your next action. Check boxes as you complete steps and commit the plan file update together with the work.
3. Milestone 0 is fully detailed here. **Milestones 1–6 each begin with a "Step 0: author the detailed plan"** task — use the superpowers:writing-plans skill to expand the milestone brief into its own plan file at the stated path, then execute it. Each milestone must end with working, tested software.
4. Product laws you may never violate are in `proof-os-experience-design.md` §Integrity Constitution. The design spec wins every conflict.

## Target Repo Structure

```
proof-os/
├── CLAUDE.md                        # agent orientation (exists)
├── AGENTS.md                        # tool-agnostic mirror of CLAUDE.md (exists)
├── proof-os-prd.md                  # product requirements (exists)
├── proof-os-experience-design.md    # UX/brand/moments (exists; visual system amended)
├── proof-os-ai-architecture.md      # BYOK AI design (exists, not yet implemented)
├── proof-os-schema.sql              # canonical schema (exists; RLS + grants)
├── docs/superpowers/{specs,plans}/  # this plan + spec (exists)
├── archive/                         # superseded originals (exists)
├── package.json                     # pnpm workspace root
├── pnpm-workspace.yaml
├── tsconfig.base.json
├── supabase/
│   ├── config.toml                  # ports shifted +10; auth redirect allowlist
│   └── migrations/
│       ├── 0001_init.sql            # copied from proof-os-schema.sql
│       ├── 0002_handle_new_user.sql # auth.users trigger -> users + user_settings
│       └── 0003_grant_data_api_privileges.sql  # Data API GRANTs (see M1 notes)
├── packages/shared/                 # pure domain logic, zero I/O
│   ├── src/rating/{constants,engine}.ts
│   ├── src/streak/engine.ts
│   ├── src/index.ts
│   └── test/{rating,streak}.test.ts
├── apps/api/                        # NestJS
│   └── src/modules/{auth,users,checklists,habits,metrics,decisions,rating,ring,ai,notifications}/
│       # auth + users exist (M1); the rest are M2+ targets
└── apps/web/                        # Next.js 16, WOW-factor visual system
    └── src/{app,components,lib}/
        # app/ has: /, /login, /auth/callback, /settings
```

## Milestone Tracker

- [x] **M0 — Foundation** (fully detailed below): workspace, domain engines (TDD), schema applied, app scaffolds, CI
- [x] **M1 — Auth & Accounts**: Supabase auth, user settings, RLS verified by tests
- [x] **M2 — Evidence Logging**: checklists/habits/metrics CRUD, the Ring + streak persistence, template library
- [x] **M3 — Decision Journal & Judgment Rating**: capture, sealing, the Docket, blind grading, rating integration
- [~] **M4 — BYOK AI**: provider configs + key crypto, adapter, three AI flows, Week Card — **partial by design**: infrastructure (encryption, all 5 adapters, verify-on-save) + checklist drafting are complete and live-tested; weekly review AI, decision capture AI, Week Card, and insight mining remain open — see the M4 brief and completion notes below
- [~] **M5 — Onboarding & Moments**: full Verdict Zero onboarding flow, ghost states for every currently-shippable screen, and 2-of-3 Receipts rule types — **partial by design**: Card Wall/weekly-review ghost states (tied to the existing M4 deferral), the Receipts "trend crossing" rule, the checklist-completion-rate variant of "personal record," and a real per-domain calibration breakdown are all explicitly deferred — see the M5 plan header and completion notes below
- [x] **M6 — Notifications & Trust**: `notification_outbox` dispatcher, Verdict Drops, checklist-in-progress/ring-expiring nudges, the Comeback Protocol, the Monthly Proof Report, per-trigger mutes, a permanent Integrity Constitution settings page, and one-click export/delete — see completion notes below
- [x] **M7 — Launch Readiness**: deployment config for both apps (Render + Vercel), a from-scratch hosted-Supabase deployment guide, a real landing page, a login redesign, a 3-mechanism motion pass, and the `ReceiptMoment` accessibility fix — executed ahead of M6 (independent scope; see the M7 plan header) — see completion notes below
- [x] **M5 Continuation**: closes all five items M5 deferred — the Receipts trend-crossing rule, the checklist-completion-rate personal-record variant, archetype-driven personalization (template ranking + AI tone), full onboarding resumability, and the per-domain calibration breakdown (unblocked via a real schema change, no longer permanently blocked) — executed after M7 (independent scope); see the M5 Continuation plan and completion notes below

---

# Milestone 0 — Foundation

### Task 1: Workspace scaffold

**Files:**
- Create: `package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`, `.gitignore`, `.nvmrc`

- [x] **Step 1: Create root files**

`package.json`:

```json
{
  "name": "proof-os",
  "private": true,
  "engines": { "node": ">=20" },
  "scripts": {
    "test": "pnpm -r test",
    "build": "pnpm -r build",
    "lint": "pnpm -r lint"
  },
  "packageManager": "pnpm@9.0.0"
}
```

`pnpm-workspace.yaml`:

```yaml
packages:
  - "packages/*"
  - "apps/*"
```

`tsconfig.base.json`:

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "skipLibCheck": true,
    "declaration": true,
    "sourceMap": true
  }
}
```

`.gitignore`:

```gitignore
node_modules/
dist/
.next/
.env
.env.*
!.env.example
supabase/.temp/
coverage/
```

`.nvmrc`:

```text
20
```

- [x] **Step 2: Verify install**

Run: `pnpm install`
Expected: completes without error (no packages yet, creates lockfile).

- [x] **Step 3: Commit**

```bash
git add -A && git commit -m "chore: pnpm workspace scaffold"
```

### Task 2: packages/shared scaffold

**Files:**
- Create: `packages/shared/package.json`, `packages/shared/tsconfig.json`, `packages/shared/vitest.config.ts`, `packages/shared/src/index.ts`

- [x] **Step 1: Create package files**

`packages/shared/package.json`:

```json
{
  "name": "@proof-os/shared",
  "version": "0.1.0",
  "type": "module",
  "main": "./dist/index.js",
  "types": "./dist/index.d.ts",
  "scripts": {
    "build": "tsc -p tsconfig.json",
    "test": "vitest run"
  },
  "devDependencies": {
    "typescript": "^5.5.0",
    "vitest": "^2.0.0"
  },
  "dependencies": {
    "date-fns": "^3.6.0"
  }
}
```

`packages/shared/tsconfig.json`:

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": { "outDir": "dist", "rootDir": "src" },
  "include": ["src"]
}
```

`packages/shared/vitest.config.ts`:

```ts
import { defineConfig } from "vitest/config";
export default defineConfig({ test: { include: ["test/**/*.test.ts"] } });
```

`packages/shared/src/index.ts`:

```ts
export * from "./rating/constants.js";
export * from "./rating/engine.js";
export * from "./streak/engine.js";
```

(The two engine modules don't exist yet — created in Tasks 3–4. `pnpm build` will fail until then; that's expected.)

- [x] **Step 2: Install**

Run: `pnpm install`
Expected: vitest + typescript resolved.

- [x] **Step 3: Commit**

```bash
git add packages/shared pnpm-lock.yaml && git commit -m "chore: shared domain package scaffold"
```

### Task 3: Judgment Rating engine (TDD)

The rating math is defined in the spec §3.1 N3 and `proof-os-experience-design.md`. It is a pure function — no I/O, no dates.

**Files:**
- Create: `packages/shared/src/rating/constants.ts`, `packages/shared/src/rating/engine.ts`
- Test: `packages/shared/test/rating.test.ts`

- [x] **Step 1: Write the failing tests**

`packages/shared/test/rating.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import {
  brier, expectedScore, updateRating, tierFor, stakePreview,
  RATING_START,
} from "../src/index.js";

describe("brier", () => {
  it("scores a confident hit near zero", () => {
    expect(brier(85, 1)).toBeCloseTo(0.0225, 6);
  });
  it("scores a confident miss high", () => {
    expect(brier(85, 0)).toBeCloseTo(0.7225, 6);
  });
  it("scores a partial outcome", () => {
    expect(brier(70, 0.5)).toBeCloseTo(0.04, 6);
  });
});

describe("expectedScore", () => {
  it("is 0 at the 1200 anchor", () => {
    expect(expectedScore(1200)).toBeCloseTo(0, 6);
  });
  it("clamps high ratings to 0.85", () => {
    expect(expectedScore(3000)).toBe(0.85);
  });
  it("clamps low ratings to -0.2", () => {
    expect(expectedScore(200)).toBe(-0.2);
  });
});

describe("updateRating", () => {
  it("rewards a calibrated confident hit (provisional K=40)", () => {
    const r = updateRating({ rating: RATING_START, gradedCount: 0, confidence: 85, outcome: 1, kind: "standard" });
    expect(r.delta).toBeCloseTo(38.2, 1); // 40 * (0.955 - 0)
    expect(r.k).toBe(40);
  });
  it("penalizes a confident miss less than the gain of a hit (proper scoring)", () => {
    const r = updateRating({ rating: RATING_START, gradedCount: 0, confidence: 85, outcome: 0, kind: "standard" });
    expect(r.delta).toBeCloseTo(-17.8, 1); // 40 * (-0.445 - 0)
  });
  it("drops to standard K=16 after 10 grades", () => {
    const r = updateRating({ rating: RATING_START, gradedCount: 10, confidence: 85, outcome: 1, kind: "standard" });
    expect(r.k).toBe(16);
    expect(r.delta).toBeCloseTo(15.28, 2);
  });
  it("caps any single loss at -30", () => {
    const r = updateRating({ rating: RATING_START, gradedCount: 0, confidence: 99, outcome: 0, kind: "standard" });
    expect(r.delta).toBe(-30); // raw would be ~-38.4
  });
  it("floors at 1000 during the first 20 grades", () => {
    const r = updateRating({ rating: 1005, gradedCount: 5, confidence: 90, outcome: 0, kind: "standard" });
    expect(r.newRating).toBe(1000);
  });
  it("does not floor after 20 grades", () => {
    const r = updateRating({ rating: 1005, gradedCount: 25, confidence: 90, outcome: 0, kind: "standard" });
    expect(r.newRating).toBeLessThan(1000);
  });
  it("weights seed decisions at 25%", () => {
    const r = updateRating({ rating: RATING_START, gradedCount: 0, confidence: 85, outcome: 1, kind: "seed" });
    expect(r.delta).toBeCloseTo(38.2 * 0.25, 2);
  });
  it("weights sprint decisions at 50%", () => {
    const r = updateRating({ rating: RATING_START, gradedCount: 0, confidence: 85, outcome: 1, kind: "sprint" });
    expect(r.delta).toBeCloseTo(38.2 * 0.5, 2);
  });
  it("hedging at 50% earns almost nothing on a hit", () => {
    const r = updateRating({ rating: RATING_START, gradedCount: 0, confidence: 50, outcome: 1, kind: "standard" });
    expect(r.delta).toBeCloseTo(20, 0); // s = 0.5; honesty at true belief beats this over time at higher ratings
  });
});

describe("tierFor", () => {
  it.each([
    [1100, "Calibrating"], [1200, "Sound"], [1400, "Sharp"],
    [1600, "Shrewd"], [1800, "Master Operator"], [2000, "Oracle"],
  ])("maps %i to %s", (rating, tier) => {
    expect(tierFor(rating)).toBe(tier);
  });
});

describe("stakePreview", () => {
  it("shows asymmetric stakes for high confidence", () => {
    const p = stakePreview({ rating: 1400, gradedCount: 30, confidence: 85, kind: "standard" });
    expect(p.ifHit).toBeGreaterThan(0);
    expect(p.ifMiss).toBeLessThan(0);
    expect(Math.abs(p.ifMiss)).toBeGreaterThan(Math.abs(p.ifHit)); // at above-par ratings, misses cost more
  });
});
```

- [x] **Step 2: Run tests to verify they fail**

Run: `pnpm --filter @proof-os/shared test`
Expected: FAIL — modules `src/rating/constants.ts` / `src/rating/engine.ts` not found.

- [x] **Step 3: Implement**

`packages/shared/src/rating/constants.ts`:

```ts
export const RATING_START = 1200;
export const K_PROVISIONAL = 40;
export const K_STANDARD = 16;
export const PROVISIONAL_GRADES = 10; // grades before K drops
export const FLOOR_GRADES = 20;       // grades during which the floor applies
export const RATING_FLOOR = 1000;
export const MAX_SINGLE_LOSS = 30;
export const SEED_WEIGHT = 0.25;      // retro-graded onboarding decisions
export const SPRINT_WEIGHT = 0.5;     // review gap < 7 days
```

`packages/shared/src/rating/engine.ts`:

```ts
import {
  K_PROVISIONAL, K_STANDARD, PROVISIONAL_GRADES, FLOOR_GRADES,
  RATING_FLOOR, MAX_SINGLE_LOSS, SEED_WEIGHT, SPRINT_WEIGHT,
} from "./constants.js";

export type OutcomeScore = 0 | 0.5 | 1;
export type DecisionKind = "standard" | "seed" | "sprint";
export type Tier =
  | "Calibrating" | "Sound" | "Sharp" | "Shrewd" | "Master Operator" | "Oracle";

/** Brier score of a confidence (0-100) against an outcome. Lower is better. */
export function brier(confidence: number, outcome: OutcomeScore): number {
  const c = confidence / 100;
  return (c - outcome) ** 2;
}

/** Par score for a rating: logistic anchored at 1200, clamped to [-0.2, 0.85]. */
export function expectedScore(rating: number): number {
  const e = 2 / (1 + Math.exp(-(rating - 1200) / 350)) - 1;
  return Math.min(0.85, Math.max(-0.2, e));
}

export function kFactor(gradedCount: number): number {
  return gradedCount < PROVISIONAL_GRADES ? K_PROVISIONAL : K_STANDARD;
}

function weightFor(kind: DecisionKind): number {
  if (kind === "seed") return SEED_WEIGHT;
  if (kind === "sprint") return SPRINT_WEIGHT;
  return 1;
}

export interface RatingUpdateInput {
  rating: number;
  gradedCount: number; // grades completed BEFORE this one
  confidence: number;  // 0-100, locked at seal time
  outcome: OutcomeScore;
  kind: DecisionKind;
}

export interface RatingUpdate {
  newRating: number;
  delta: number;
  brier: number;
  k: number;
}

export function updateRating(input: RatingUpdateInput): RatingUpdate {
  const b = brier(input.confidence, input.outcome);
  const s = 1 - 2 * b;
  const e = expectedScore(input.rating);
  const k = kFactor(input.gradedCount);
  const raw = k * (s - e) * weightFor(input.kind);
  const capped = Math.max(raw, -MAX_SINGLE_LOSS);
  let newRating = input.rating + capped;
  if (input.gradedCount < FLOOR_GRADES && newRating < RATING_FLOOR) {
    newRating = RATING_FLOOR;
  }
  return { newRating, delta: newRating - input.rating, brier: b, k };
}

export function tierFor(rating: number): Tier {
  if (rating >= 2000) return "Oracle";
  if (rating >= 1800) return "Master Operator";
  if (rating >= 1600) return "Shrewd";
  if (rating >= 1400) return "Sharp";
  if (rating >= 1200) return "Sound";
  return "Calibrating";
}

/** Live stake preview for the capture slider: "At 85%: right +9 / wrong -24". */
export function stakePreview(
  p: Omit<RatingUpdateInput, "outcome">,
): { ifHit: number; ifMiss: number } {
  return {
    ifHit: updateRating({ ...p, outcome: 1 }).delta,
    ifMiss: updateRating({ ...p, outcome: 0 }).delta,
  };
}
```

- [x] **Step 4: Run tests to verify they pass**

Run: `pnpm --filter @proof-os/shared test`
Expected: PASS (all rating tests green).

- [x] **Step 5: Commit**

```bash
git add packages/shared && git commit -m "feat(shared): Judgment Rating engine (Brier-anchored Elo)"
```

### Task 4: Streak engine (TDD)

Pure function over day records already resolved to the **user's timezone** by the caller. Encodes: qualifying days, Operating Schedule rest days, earned-freeze consumption.

**Files:**
- Create: `packages/shared/src/streak/engine.ts`
- Test: `packages/shared/test/streak.test.ts`

- [x] **Step 1: Write the failing tests**

`packages/shared/test/streak.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { computeStreak } from "../src/index.js";

const d = (date: string, qualified: boolean) => ({ date, qualified });

describe("computeStreak", () => {
  it("counts consecutive qualifying days", () => {
    const r = computeStreak(
      [d("2026-07-01", true), d("2026-07-02", true), d("2026-07-03", true)],
      { restDays: [] }, 0,
    );
    expect(r.current).toBe(3);
    expect(r.longest).toBe(3);
    expect(r.brokenOn).toBeNull();
  });

  it("preserves (without incrementing) across declared rest days", () => {
    // 2026-07-04 is a Saturday (ISO weekday 6)
    const r = computeStreak(
      [d("2026-07-03", true), d("2026-07-04", false), d("2026-07-05", true)],
      { restDays: [6] }, 0,
    );
    expect(r.current).toBe(2);
    expect(r.brokenOn).toBeNull();
  });

  it("consumes a freeze on a missed day", () => {
    const r = computeStreak(
      [d("2026-07-01", true), d("2026-07-02", false), d("2026-07-03", true)],
      { restDays: [] }, 1,
    );
    expect(r.current).toBe(2);
    expect(r.freezesConsumed).toEqual(["2026-07-02"]);
    expect(r.brokenOn).toBeNull();
  });

  it("breaks when no freeze is available", () => {
    const r = computeStreak(
      [d("2026-07-01", true), d("2026-07-02", false), d("2026-07-03", true)],
      { restDays: [] }, 0,
    );
    expect(r.current).toBe(1);
    expect(r.longest).toBe(1);
    expect(r.brokenOn).toBe("2026-07-02");
  });

  it("tracks longest across a break", () => {
    const r = computeStreak(
      [d("2026-07-01", true), d("2026-07-02", true), d("2026-07-03", true),
       d("2026-07-04", false), d("2026-07-05", true)],
      { restDays: [] }, 0,
    );
    expect(r.longest).toBe(3);
    expect(r.current).toBe(1);
  });
});
```

- [x] **Step 2: Run tests to verify they fail**

Run: `pnpm --filter @proof-os/shared test`
Expected: FAIL — `computeStreak` not exported.

- [x] **Step 3: Implement**

`packages/shared/src/streak/engine.ts`:

```ts
import { getISODay, parseISO } from "date-fns";

export interface DayRecord {
  /** YYYY-MM-DD, resolved in the USER'S timezone by the caller — never server time. */
  date: string;
  /** true if any real act happened: checklist run, habit log, metric entry, decision, grade. */
  qualified: boolean;
}

export interface StreakSettings {
  /** Operating Schedule: ISO weekday numbers (1=Mon..7=Sun), max 2, that never break the streak. */
  restDays: number[];
}

export interface StreakResult {
  current: number;
  longest: number;
  /** Dates covered by consumed freezes, in order of consumption (oldest first). */
  freezesConsumed: string[];
  /** Most recent date the streak broke, or null. */
  brokenOn: string | null;
}

export function computeStreak(
  days: DayRecord[],
  settings: StreakSettings,
  freezesAvailable: number,
): StreakResult {
  let current = 0;
  let longest = 0;
  let freezes = freezesAvailable;
  const freezesConsumed: string[] = [];
  let brokenOn: string | null = null;

  for (const day of days) {
    if (day.qualified) {
      current += 1;
    } else if (settings.restDays.includes(getISODay(parseISO(day.date)))) {
      // rest day: streak preserved, not incremented
    } else if (freezes > 0) {
      freezes -= 1;
      freezesConsumed.push(day.date); // freeze: preserved, not incremented
    } else {
      brokenOn = day.date;
      current = 0;
    }
    longest = Math.max(longest, current);
  }
  return { current, longest, freezesConsumed, brokenOn };
}
```

- [x] **Step 4: Run tests to verify they pass**

Run: `pnpm --filter @proof-os/shared test`
Expected: PASS. Also run `pnpm --filter @proof-os/shared build` — expected: compiles clean.

- [x] **Step 5: Commit**

```bash
git add packages/shared && git commit -m "feat(shared): streak engine (rest days + earned freezes)"
```

### Task 5: Apply the schema to Supabase

**Files:**
- Create: `supabase/migrations/0001_init.sql` (copy of `proof-os-schema.sql`), `supabase/config.toml` (generated), `.env.example`

- [x] **Step 1: Initialize Supabase locally**

Run: `supabase init` (requires the Supabase CLI; install per docs if missing: `npm i -g supabase`)
Expected: creates `supabase/config.toml`.

- [x] **Step 2: Create the migration**

Copy the canonical schema: `cp proof-os-schema.sql supabase/migrations/0001_init.sql`
(`proof-os-schema.sql` at repo root stays the human-readable canonical copy; migrations are the applied history. Future schema changes = new migration files AND an update to the root file.)

- [x] **Step 3: Run it**

Run: `supabase start && supabase db reset`
Expected: migration applies with zero errors.

- [x] **Step 4: Verify tables and RLS**

Run: `supabase db diff` (expected: no drift) and
`psql "$(supabase status -o json | jq -r '.DB_URL // .db_url')" -c "\dt public.*"`
Expected: all tables from `proof-os-schema.sql` listed; spot-check `select relrowsecurity from pg_class where relname='decision_entries'` returns `t`.

- [x] **Step 5: Create `.env.example`**

```dotenv
SUPABASE_URL=
SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
# 32-byte hex key for AES-256-GCM encryption of BYOK provider keys
PROVIDER_KEY_ENCRYPTION_KEY=
```

- [x] **Step 6: Commit**

```bash
git add supabase .env.example && git commit -m "feat(db): initial Supabase migration from canonical schema"
```

### Task 6: NestJS API scaffold

**Files:**
- Create: `apps/api/` via Nest CLI, plus `apps/api/src/modules/health/health.controller.ts`

- [x] **Step 1: Scaffold**

Run: `pnpm dlx @nestjs/cli new api --directory apps/api --package-manager pnpm --skip-git`
Then set `"name": "@proof-os/api"` in `apps/api/package.json` and extend `tsconfig.base.json`.

- [x] **Step 2: Add health endpoint (test first)**

`apps/api/src/modules/health/health.controller.spec.ts`:

```ts
import { HealthController } from "./health.controller";

describe("HealthController", () => {
  it("reports ok", () => {
    expect(new HealthController().check()).toEqual({ status: "ok" });
  });
});
```

Run: `pnpm --filter @proof-os/api test` — expected FAIL (module missing). Then:

`apps/api/src/modules/health/health.controller.ts`:

```ts
import { Controller, Get } from "@nestjs/common";

@Controller("health")
export class HealthController {
  @Get()
  check(): { status: "ok" } {
    return { status: "ok" };
  }
}
```

Register in `app.module.ts` (`controllers: [HealthController]`). Run tests — expected PASS.

- [x] **Step 3: Commit**

```bash
git add apps/api pnpm-lock.yaml && git commit -m "feat(api): NestJS scaffold with health endpoint"
```

### Task 7: Next.js web scaffold with design tokens

**Files:**
- Create: `apps/web/` via create-next-app; `apps/web/src/app/globals.css` tokens

- [x] **Step 1: Scaffold**

Run: `pnpm dlx create-next-app@latest apps/web --ts --app --tailwind --eslint --src-dir --use-pnpm --no-import-alias`
Set `"name": "@proof-os/web"`.

- [x] **Step 2: Encode the brand tokens**

Take the exact palette, type stack, and motion durations from `proof-os-experience-design.md` §Brand system and define them as CSS custom properties in `globals.css` (light + dark), wire the two font families (UI + monospace numerals with `font-variant-numeric: tabular-nums`), and render a placeholder home page showing the three numbers as static markup (Ring 0, Docket 0, Judgment Rating "—") to prove tokens work.

- [x] **Step 3: Verify**

Run: `pnpm --filter @proof-os/web build`
Expected: builds clean. `pnpm --filter @proof-os/web dev` renders the token page.

- [x] **Step 4: Commit**

```bash
git add apps/web pnpm-lock.yaml && git commit -m "feat(web): Next.js scaffold with Proof brand tokens"
```

### Task 8: CI

**Files:**
- Create: `.github/workflows/ci.yml`

- [x] **Step 1: Create workflow**

```yaml
name: ci
on: [push, pull_request]
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
      - uses: actions/setup-node@v4
        with: { node-version: 20, cache: pnpm }
      - run: pnpm install --frozen-lockfile
      - run: pnpm -r build
      - run: pnpm -r test
```

- [x] **Step 2: Commit and verify**

```bash
git add .github && git commit -m "ci: build + test on push"
```

Expected: CI green on push (if a remote exists; otherwise verify `pnpm -r build && pnpm -r test` locally).

---

## M0 Completion Notes (read before starting M1)

M0 is fully built and committed to `main` (commits: workspace scaffold → shared engines → Supabase migration → API scaffold → web scaffold → CI). 29 tests passing (27 in `@proof-os/shared`, 2 in `@proof-os/api`); `pnpm -r build` and `pnpm -r test` both clean.

**Deviations from this plan, and why:**

- **Supabase local ports shifted +10** (API 54331, DB 54332, Studio 54333, Inbucket 54334, analytics 54337, shadow 54330, pooler 54339) — a different project's Supabase instance was already running on this machine on the CLI defaults. See `supabase/config.toml` for the full mapping. If you're on a clean machine, the defaults would also work, but there's no reason to change it back.
- **`apps/web` frontend goes well beyond Task 7's placeholder-tokens page.** Per direct product-owner request ("focus on the WOW factor"), the Today screen is a fully interactive, animated build: an SVG progress Ring (spring sweep animation), a horizontal week-strip calendar with a sliding gradient selection pill (`layoutId` shared-element animation), a task list with killer-item highlighting and a spring check-off animation, and a Judgment Rating badge with a count-up reveal. Uses the `motion` package (Framer Motion's current name) — installed but not in the original plan's dependency list. Design tokens (dark theme, teal→blue gradient accent, glass cards) are in `apps/web/src/app/globals.css`; this is a deliberately more expressive visual direction than the calm/ledger system in `proof-os-experience-design.md` — reconcile the two before M2 if the product should ship with one consistent look, or keep them as two intentionally different surfaces (internal note: not yet decided).
- **`apps/web/src/lib/mock-data.ts` is a temporary in-memory seed** (tasks, rating, streak) so the Today screen has something real to render and animate. There is no API wiring yet — that's M2 (checklists/habits/Ring persistence) and M3 (decisions/rating persistence). Replace the mock data source with real fetches against `apps/api` as those land; don't build more UI on top of the mock data without a plan for that swap.
- **`VoiceOrb` component (`apps/web/src/components/voice-orb.tsx`) is a UI shell only** — idle pulse, click-to-open panel, simulated listening animation. It is NOT wired to the Gemini Live API (no WebSocket, no mic capture, no key handling). That is a real, separate integration task roughly the shape of M4 but for Gemini specifically (the BYOK architecture doc's provider list doesn't currently include a real-time voice provider) — decide whether it folds into M4 or becomes its own milestone before building it further.
- **Next.js 16.2.10 / React 19.2.4** were what `create-next-app@latest` installed at build time — newer than this plan's "Next.js App Router" framing assumed. Conventions checked directly against the bundled docs (`apps/web/node_modules/next/dist/docs/`) rather than assumed from training data; Server/Client Component split and the Tailwind v4 `@theme` CSS-first config are both confirmed current. Re-check bundled docs again if picking this up much later, since the AGENTS.md this scaffold generates explicitly warns this major version has breaking changes versus older training data.
- **No browser/screenshot tool was available in this environment** to visually confirm the animations render as intended. Verification performed instead: `next build` (0 TS errors), `eslint` (clean), production server returns 200 with correct SSR content and no error markers, no runtime errors in server logs. Actually looking at it in a real browser is still outstanding.
- **Everything committed directly to `main`**, no feature branch — consistent with how this repo's docs/spec commits were already handled earlier in the session; revisit if the project moves to a PR-based workflow.

---

# Milestone 1 — Auth & Accounts (brief)

**Detailed plan path:** `docs/superpowers/plans/2026-07-05-m1-auth-accounts.md`

- [x] **Step 0: Author the detailed plan** with superpowers:writing-plans from this brief + the spec.
- [x] Execute it.

**Scope:** Supabase Auth (email magic link) wired into `apps/web`; API guard validating the Supabase JWT (NestJS guard reading `Authorization: Bearer`); `users` row auto-created on first login (id = `auth.uid()`, timezone from browser); `user_settings` CRUD (timezone, Operating Schedule rest days max 2, verdict-drop slot, quiet hours). **RLS proof tests:** an integration test that user A cannot read user B's rows on every user-scoped table.
**Acceptance:** login round-trip works locally; RLS test suite green; settings editable in a minimal settings screen.

## M1 Completion Notes (read before starting M2)

M1 is fully built and committed to `main`. 39 automated tests passing across the workspace (27 shared + 5 api unit + 7 api e2e + 5 web); `pnpm -r build` clean.

**Two significant bugs were found by testing against the live local Supabase instance rather than trusting assumptions — both are now fixed and documented inline where they were found:**
- `supabase/config.toml`'s `additional_redirect_urls` didn't allowlist the app's callback URL, so Supabase silently fell back to `site_url` and dropped the path. Fixed; see Task 8 in the detailed M1 plan. **If you run the app on a port other than 3000, add that port's callback URL to this list too** — confirmed by hand when a port mismatch reintroduced the exact same symptom mid-milestone.
- `0001_init.sql` enabled RLS everywhere but never `GRANT`ed the underlying table privileges (except `ai_provider_configs`). Current Supabase default-ACL policy restricts `anon`/`authenticated`/`service_role` to no CRUD privileges at all on tables created by the `postgres` role — RLS policies are irrelevant until the table grant exists. Fixed in `supabase/migrations/0003_grant_data_api_privileges.sql` (also folded into the canonical `proof-os-schema.sql`, and re-verified by running that whole file as one script against a scratch schema). **Any new table added in M2+ needs a matching `GRANT` in the same migration that creates it, or every query against it will fail with "permission denied" no matter how correct its RLS policy is.**

**Also found:** the Supabase JS client defaults to the *implicit* auth flow, not PKCE — only matters for scripts/tests that call `signInWithOtp` directly; the real app is unaffected since `@supabase/ssr`'s `createBrowserClient` already defaults to PKCE.

**Genuine unverified gap:** the PKCE `code_verifier` hand-off between browser and server (via a cookie `@supabase/ssr` manages internally) could not be exercised end-to-end without a real browser — no browser or browser-automation tool was available in this environment. Everything else was verified by scripting against the real running app and the real local Supabase instance: routes respond correctly, the proxy protects `/settings`, the auth email round-trip completes, RLS blocks cross-user reads on all 4 policy shapes. **Do the one manual browser click-through in Task 10 Step 2 before trusting login fully works.**

**Architecture decision for M2+ to follow:** owner-CRUD tables (habits, checklists, metrics, decisions in M2/M3) should be written directly by `apps/web` via a user-scoped Supabase client (Server Actions), the same pattern `user_settings` uses here — not proxied through `apps/api`. `apps/api` is reserved for owner-READ system-computed tables (Ring, Judgment Rating, Receipts) where business logic must run server-side with the service-role key. The `SupabaseAuthGuard` built here is that pattern's entry point for M2's Ring computation and M3's rating engine.

# Milestone 2 — Evidence Logging & the Ring — complete

**Detailed plan:** `docs/superpowers/plans/2026-07-06-m2-evidence-ring.md`

- [x] **Step 0: Author the detailed plan.**
- [x] Execute it.

**Scope:** CRUD APIs + minimal calm UI for checklists (+items, one killer item enforced per checklist), daily checklist runs (`checklist_runs`/`checklist_run_items`), habits + logs, metrics + entries. Template library: "start from template" using the seeded `checklist_templates`. **The Ring:** server endpoint `GET /ring/today` computing qualification from the day's events in the user's timezone; streak persistence using `computeStreak` from `@proof-os/shared` (never reimplemented).
**Acceptance:** a user can build a checklist from a template, run it, log habits/metrics, and watch the Ring close; streak survives a declared rest day; all engines covered by the shared package's tests plus API integration tests. All met — see completion notes below.

**Explicitly deferred from the original brief:** freeze earn hooks (weekly review +1 — no reviews exist until M4; on-due-date grade +1 — no grading exists until M3), 7/30/100/365 milestone cards (presentation polish on top of `RingToday.current`, no acceptance criterion depends on it), offline-tolerant client cache for the run screen (the run screen already works against live data on every toggle; an offline cache is a distinct enhancement, not needed for M2's acceptance bar). Checklist items are also not editable after creation in this milestone — archive and recreate if they need to change.

## M2 Completion Notes

Three real, previously-latent bugs were found and fixed while building this milestone — all found by testing against the live local Supabase instance, not by trusting assumptions, continuing the discipline M0/M1 established:

1. **`SupabaseAuthGuard` never actually worked against a real Supabase-issued token.** It verified JWTs locally via `jsonwebtoken.verify(token, SUPABASE_JWT_SECRET)` — correct only for shared-secret HS256 tokens. This local Supabase instance issues per-project **asymmetric ES256** JWTs, so every real, live-issued token was silently rejected as "invalid or expired." This went unnoticed since M1 because the only test exercising the guard (`users.e2e-spec.ts`) fabricated its own HS256 token instead of using a real one from a real sign-in. Fixed by delegating verification to Supabase itself (`supabase.auth.getUser(token)`), matching the pattern `apps/web`'s `proxy.ts` already uses. **Any code relying on `SupabaseAuthGuard` before this fix was never actually proven to work with a real browser session.**
2. **`@proof-os/shared` being pure ESM broke cross-package consumption from `apps/api` (CommonJS) in two different ways.** A static `import` transpiled to `require()` and threw `ERR_REQUIRE_ESM` at runtime on Node versions without `require(esm)` enabled (CI runs Node 20). Switching to a dynamic `import()` sidestepped that, but broke a *different* way under Jest: Jest executes compiled test modules inside a sandboxed `vm.Script`, and a real dynamic `import()` of ESM inside that sandbox throws `ERR_VM_DYNAMIC_IMPORT_CALLBACK_MISSING_FLAG` without `--experimental-vm-modules`. The actual fix was structural, not another import workaround: `packages/shared` now builds as CommonJS (dropped `"type": "module"`, overrode `module`/`moduleResolution` to `commonjs`/`node` in its `tsconfig.json`) since nothing in this monorepo needs it to be ESM. **Any future package added to `packages/*` should default to CommonJS output unless there's a specific, deliberate reason for ESM.**
3. **Two GRANT gaps, same root cause as M1's, on tables M1 never anticipated `service_role` touching.** M1's GRANT migration covered "`authenticated` gets CRUD on owner-CRUD tables" and "`service_role` gets CRUD on owner-READ tables," but never anticipated `service_role` needing to read or write a client-owned (owner-CRUD) table at all. M2 introduces two real needs for that: the Ring endpoint reads `users.timezone`/`created_at` and `user_settings.rest_days`, and e2e tests need to seed/backdate rows across `checklists`/`habits`/etc. directly via the service-role admin client (the same convention already used against `user_streaks`/`streak_freezes`). Fixed via `supabase/migrations/0005_grant_service_role_owner_crud_tables.sql`, granting `service_role` full CRUD on every owner-CRUD table. **Any new backend (`apps/api`) code path that reads or writes a client-owned table needs to check this grant exists first.**

Also fixed, a real (if smaller) schema gap found while designing the run-toggle logic: `checklist_run_items` had no unique constraint on `(checklist_run_id, checklist_item_id)`, so there was no safe `upsert` target. Fixed via `supabase/migrations/0004_checklist_run_items_unique.sql`.

**Design decisions locked in during this milestone, load-bearing for anyone touching the Ring or cross-app calls next:**
- `apps/api` is now fixed on port **3001** (`PORT=3001` in its `.env`); `apps/web` stays on 3000. `apps/web` reads `API_URL=http://localhost:3001` (server-only, no `NEXT_PUBLIC_` prefix — the browser never calls `apps/api` directly, only `apps/web`'s Server Components/Actions do, so no CORS is needed anywhere in this milestone).
- The Ring's `user_streaks.last_qualifying_date` tracks the last *finalized* day, and finalization deliberately **excludes today**: on each call, only days strictly before today get folded into persisted `current_length`/`longest_length`/`streak_freezes.consumed_on`; today's own qualification is checked live and added to the persisted current *for display only*. This is what makes the Ring visually close the instant a real act is logged, without ever prematurely breaking the streak or burning a freeze mid-day.
- A gap longer than 370 days between Ring calls is treated as an unrecoverable break (`current_length` resets to 0, `longest_length` preserved) rather than walked day-by-day, as a performance/sanity bound.
- End-to-end data path verified live (real signup → template checklist → item-by-item run completion → habit log → metric entry → `GET /ring/today` reporting `current: 1, todayQualified: true`) via a throwaway script, since driving the actual Next.js Server Actions requires a real browser session cookie (same PKCE limitation already documented for M1's login flow — this remains the one thing that needs an actual browser click-through, not scriptable).

# Milestone 3 — Decision Journal & Judgment Rating — complete

**Detailed plan:** `docs/superpowers/plans/2026-07-06-m3-decisions-rating.md`

- [x] **Step 0: Author the detailed plan.**
- [x] Execute it.

**Scope:** manual decision capture form (all `decision_entries` fields incl. tripwire + confidence slider with live `stakePreview` from shared); **sealing** — `sealed_at` set on save, immutability of confidence/expected outcome/chosen option enforced by API AND the DB trigger (both proven live); the Docket (list view: max 3 cards, oldest first, blurred confidence, 30-day extension action); **blind grading** two-step flow per experience doc (entry blurred → blind form hides confidence/rationale/expected outcome → reveal diff + rating delta); one post-reveal revision, `revised_after_reveal` marked; rating integration — `updateRating` from shared, persisted to `rating_state` + `rating_history` atomically via two new Postgres functions; provisional band + tier display; Blind Spot card on drops; calibration curve unlock at 10 grades with ghost state + progress meter before it.
**Acceptance:** end-to-end capture → seal → due → docket → blind grade → rating moves and history row written, verified live via a real signup + grading round trip; immutability proven both at the API layer (a pure guard function) and the DB trigger (a direct service-role tamper attempt post-grade, rejected); a run of 8 confident misses in the e2e suite never breaches the -30 loss cap or the 1000 floor. All met — see completion notes below.

**Explicitly deferred/approximated from the original brief:** the Blind Spot card's canonical copy ("You were 85% confident on *vendor* decisions...") needs topic categorization that doesn't exist in this schema — approximated with the `decision_calibration` view's confidence-bucket pattern instead (still data-derived and pattern-level, just bucketed by confidence rather than topic; falls back to a single-decision framing when a bucket has fewer than 3 graded decisions, to avoid claiming a "pattern" prematurely). The "max 2 sprints count toward the calibration-curve unlock" rule and the "seed" stakes tier (Verdict Zero's retro-graded decision) are out of scope here — no sprint-counting cap was needed since this milestone's capture flow doesn't yet produce enough sprint decisions to matter, and `seed` decisions only originate from M5's onboarding flow.

## M3 Completion Notes

Unlike M0–M2, this milestone did not surface a new, previously-unknown bug during live testing — but the discipline those milestones established (checking for missing auto-create rows before assuming a table is populated) caught one **before** it shipped, by pattern-matching rather than by a failed test: `rating_state` has no signup trigger (same gap M2 found for `user_streaks`), so a user's very first grade would have 404'd against a nonexistent row. Fixed in `GradingService.grade()` with an `ON CONFLICT DO NOTHING` upsert immediately before reading the row — confirmed correct by the grading e2e suite's very first test (a brand-new user's first-ever grade) and the live smoke test, both passing on the first real run.

**Design decisions locked in during this milestone:**
- Reads (the Docket, the calibration curve, the current rating) go straight from `apps/web` to three views the schema already defined for this exact purpose (`docket`, `decision_calibration`, `rating_current`) — no `apps/api` round trip needed just to display rating data. Only the grade **write** needs `apps/api`, because it has to touch three tables atomically.
- That atomicity is real, not aspirational: two new Postgres functions (`apply_grade`, `apply_grade_revision`) do the multi-table write as one transaction, taking already-computed numbers as parameters. They contain zero rating math — `updateRating` from `@proof-os/shared` is still the only place the Brier/Elo formulas exist, matching the schema's own "never reimplemented elsewhere" instruction.
- The Docket view deliberately excludes `confidence_pct` (confirmed by the schema's own comment, written back in M0): the blurred numeral on a Docket card is a placeholder, not a blurred real value. The real value is fetched exactly once, when the grading flow is entered (`getDecisionForGrading`), and the client's own rendering choices — blur at entry, hide during blind grading, reveal after submission — create the blind experience without a second round trip.
- `RatingBadge`'s `delta` prop is now optional: the persistent Today-screen badge shows standing only (no animated pill), while the Sealed Verdict reveal moment gets its own dedicated, richer animation in `grading-flow.tsx` (diff view, mono count-up, Blind Spot card) rather than reusing the compact badge.

# Milestone 4 — BYOK AI & the Week Card (brief) — infrastructure + checklist drafting complete; rest open

**Detailed plan:** `docs/superpowers/plans/2026-07-06-m4-byok-ai.md`

- [x] **Step 0: Author the detailed plan.**
- [x] Execute it (partial scope — the plan itself states the reduction up front; see its header).

**Original scope:** per `proof-os-ai-architecture.md` — `ai_provider_configs` CRUD with AES-256-GCM encryption (key from `PROVIDER_KEY_ENCRYPTION_KEY`), verify-on-save test call, masked display; `LlmAdapter` interface + adapters (Anthropic, OpenAI, Google, OpenRouter/custom via OpenAI shape) with normalized `converse` (streaming) and `extract` (schema-constrained + zod post-validation + `RefusalError` handling); the three flows with manual fallbacks: AI decision capture (probe → structure → user confirms → seal), AI checklist drafting (confession → draft → must-edit-one → save), AI weekly review (interview → extraction → **Week Card** composition with ≥2-citation identity rule + hard-week variant → card wall). Weekly review completion earns +1 freeze.

**What's actually done:** `ai_provider_configs` full lifecycle (connect/verify-on-save/masked display/hard delete) from a real Settings screen; all 5 `LlmAdapter`s + factory; AES-256-GCM encryption service; checklist drafting end-to-end (single `extract()` call — no conversational pass needed for this flow — with one automatic repair re-prompt, zod post-validation, `ai_review_sessions` persistence, and a one-line connect prompt when no key is set). The Google/Gemini adapter is **live-verified** against the real API (a real key was available this session); the other four adapters are contract-tested against mocked `fetch` only.

**What's still open (tracked here, not silently dropped):** the AI-conducted interview UX for weekly review and decision capture (both need real multi-turn `converse()` interviews — each a substantial UI investment); Week Card composition/rendering/export; scheduled insight mining (`ai_insights`, the ≥2-citation rules-layer gate, cron/queue infrastructure — comparable in size to M6's notification outbox, natural to pair with that work); true SSE token streaming (buffered/single-chunk delivery for now, which the architecture doc itself explicitly tolerates); prompt caching (explicitly non-critical per the architecture doc).
**Acceptance (for the scope actually attempted):** a real key connects and is verified live; an invalid key is rejected without being persisted; a checklist draft round-trips through the real API, zod validation, and persistence; the no-key path degrades to a one-line connect prompt, never a wall. All met — see completion notes below. The original brief's full acceptance criteria ("each flow completes on at least two providers... with no key every flow's form fallback works") are **not** met, since two of three flows and the Week Card aren't built yet.

## M4 Completion Notes (partial milestone — by design, see the plan header)

**One real bug found and fixed by live testing, exactly matching every prior milestone's pattern:** Gemini's `responseSchema` is a restricted JSON Schema subset (an OpenAPI 3.0 Schema Object) and rejects the entire request with a 400 the instant it sees a keyword it doesn't recognize — `additionalProperties`, specifically, which the canonical checklist-draft JSON Schema uses (and which OpenAI's strict mode actually *requires*, so the shared schema was correctly left alone). Training data about "JSON Schema support" across providers is not reliable here — confirmed only by sending a real request and reading the real 400 body. Fixed by having `GeminiAdapter` recursively strip unsupported keywords before sending, isolated entirely inside the adapter rather than touching the schema every other provider depends on.

**A genuinely useful side effect of the live test, not a bug:** the same live call's first real response marked 4 items `is_killer_item: true` instead of exactly 1 — a live demonstration of the exact gap `proof-os-ai-architecture.md` §4.2 warns about ("provider schema modes constrain shape, not semantics"). The zod defensive-validation layer caught it and the one-automatic-repair-reprompt mechanism produced a corrected draft on the next attempt. This is the design working as intended, proven against a real model's real behavior rather than assumed from the spec.

**Verified live, twice:** once via the Jest e2e suite (connect real key / reject invalid key / full draft round-trip / no-key degradation — 4 tests against the actual Gemini API), and once via a standalone script mirroring the exact frontend flow end-to-end (connect → save a real checklist from a real draft → confirm persisted items). The second run also incidentally proved the security model at the database layer, not just in application code: a direct client-side `select('encrypted_key')` against `ai_provider_configs` returned `permission denied for table ai_provider_configs` — the column-level `REVOKE`/`GRANT` from the original schema authoring genuinely blocks it, it isn't just an application-layer convention.

**Design decisions:**
- `PROVIDER_KEY_ENCRYPTION_KEY` (a 32-byte key, base64, `apps/api/.env`) is the direct AES-256-GCM data-encryption key — a deliberate simplification of the architecture doc's KMS-wrapped design, matching this project's own original brief. A real KMS wrapping this key remains a pre-production hardening item, not something local dev needs.
- Reads of `ai_provider_configs`' safe columns go straight from `apps/web` via RLS + the column-level grant (no `apps/api` round trip just to display connection status); all writes (which touch the ciphertext, and need a live verify call) go through `apps/api`.
- `converse()` is buffered (one chunk + done) rather than token-streamed in this pass — the architecture doc explicitly tolerates this as a legitimate degraded mode for non-streaming endpoints, so upgrading to true SSE later is additive, not a breaking interface change.

# Milestone 5 — Onboarding & Moments (brief) — onboarding, ghost states, and the Receipts engine complete; four items deferred by design

**Detailed plan:** `docs/superpowers/plans/2026-07-06-m5-onboarding-moments.md`

- [x] **Step 0: Author the detailed plan.**
- [x] Execute it (partial scope — see the plan's own header for the explicit reduction).

**Scope:** the full Verdict Zero flow from the experience doc: Pick Your Proof (6 archetype cards + free text → `users.archetype`), Connect-your-AI (skippable, form fallbacks), retro seed decision (confidence captured BEFORE outcome; `is_seed`, 25% weight; rating born on screen), One Live Wire (wax-seal moment + 48-hour micro-decision so the first verdict lands day 2), checklist-from-confession, closing Receipt screen (every line deep-links to its artifact), progressive disclosure locks with honest reasons + unlock-all; ghost states for every empty screen (inventory in experience doc §8); Receipts rules engine (user-variance thresholds, ≤2/metric/month, evidence_refs mandatory, full-screen receipt moment).
**Acceptance:** a fresh account reaches a non-empty dashboard with a live rating in under 10 minutes without an AI key; with a key, the AI variants run; every celebratory surface renders its receipt.

## M5 Completion Notes

M5 shipped the full 7-screen Verdict Zero onboarding flow: Pick Your Proof (archetype capture), the skippable Connect-your-AI step, the retro seed decision (confidence locked in before the outcome is asked, exactly as the experience doc requires), the Integrity Constitution screen, One Live Wire (a real sealed decision plus its 48-hour micro-decision), checklist-from-confession, and the closing Receipt screen. None of this needed a single change to the Judgment Rating engine or its API surface: the seed decision reuses the same `decision_entries` insert shape `createAndSealDecision` already established in M3, and its grading calls the **existing, unmodified** `POST /decisions/:id/grade` endpoint — `GradingService` already resolved `seed` decisions to 25% weight from M3 onward, it just had never been exercised by a real seed decision until now. `apps/api/test/onboarding.e2e-spec.ts` proves this live, asserting `weight === 0.25` on the seed grade's rating-history row against the real API and real local Supabase, not a mock. Alongside onboarding, this milestone also shipped ghost states for every empty/locked screen that currently exists (Docket, the calibration curve, the Brier trendline, Checklists, Habits, Metrics, the Receipts ledger, and the AI-no-key state), a new Judgment Rating dossier page, the Receipts engine itself (the new-90-day-max and personal-record rule types, both live-tested against the real API), and Settings → Unlocks (the one-tap unlock-everything override). The Receipts engine runs synchronously on every Today-page load (`GET /receipts/evaluate`, called alongside the existing `GET /ring/today`) rather than through new cron/queue infrastructure — this matches the experience doc's own "fires... on the next app open" delivery model exactly, and leaves the queue-infrastructure investment for M6's notification outbox as originally earmarked.

**Six scope items were explicitly deferred, none of them silently:** the Card Wall and weekly-review ghost states are not built, because their underlying screens (Week Card composition, the AI/form weekly-review flow) don't exist yet — this is the same M4 deferral surfacing again in the ghost-state inventory, not new scope lost here. The Receipts "trend crossing" rule (trailing 7-day mean crossing the trailing 90-day mean by ≥0.75σ, "sustained 3 days") is deferred because its sustain-window semantics are genuinely ambiguous in the spec, and guessing an interpretation risked shipping a rule that fires on the wrong signal — new-90-day-max and personal-record shipped complete instead, since both are unambiguous. The checklist-completion-rate variant of "personal record" (the spec names two: best habit run length, and best monthly checklist completion rate) is deferred for the same reason — it needs its own "which days count toward the denominator" definition that the habit-run-length instance didn't need. The real per-domain calibration breakdown remains a permanently-locked ghost state with a genuine progress meter, not a fake table, because `decision_entries` has no domain/category column to bucket by — the same honest limitation M3 already hit for the Blind Spot card, now surfacing again at the 50-grade unlock. This one is blocked on a future schema change, not a future engineering pass. Archetype-driven AI tone variation and checklist-template-pack filtering are deferred too: the four seeded checklist templates (`morning-launch`, `pre-ship`, `weekly-shutdown`, `pre-decision`) don't map 1:1 onto the six archetype cards' named packs from the experience doc's table, and `users.archetype` is captured and stored exactly as specified (schema-critical) without yet driving that deeper personalization, which would need per-archetype prompt engineering in the `apps/api` AI module rather than a guessed, mismatched mapping. And full onboarding resumability — persisting the exact in-progress step in a dedicated column — is deferred as well; the lighter, derived-from-existing-state resumability (`resolveResumeStep`, which inspects archetype/seed-decision/checklist state directly) shipped instead, and is sufficient to prevent duplicate seed decisions or a restart-from-scratch on reload.

**Two real bugs were found and fixed by testing against the live systems, continuing the pattern every prior milestone established:**

1. Supabase-js's `.contains()` filter serializes a plain JS array argument using Postgres native-array literal syntax (`{...}`), not JSON — correct for a `text[]`/`int[]` column, wrong for a `jsonb` column storing a JSON array. The Receipts engine's evidence-based dedupe check (`alreadyFiredFor`) silently never worked because of this: the query errored with Postgres code 22P02 ("invalid input syntax"), and the surrounding code discarded the error, so a failed dedupe check read as "no match" instead of failing loudly. Fixed by passing `JSON.stringify(...)` instead of a raw array (which hits `.contains()`'s string branch and produces valid `cs.` JSON-containment syntax), and by no longer discarding the query's `error` — a query failure now throws instead of silently reading as "not a duplicate." Found and proven via a live e2e test that reverted the fix and confirmed the exact expected test failure reappeared, then re-applied it and confirmed the pass.
2. `rating_current` (a Postgres view) had a `GRANT SELECT` for `authenticated` but none for `service_role` — invisible until the M5 onboarding e2e test became the first code path to read it via the service-role admin client, which returned nothing, silently. This is the third occurrence of this project's most-repeated bug class (missing GRANT), but the first one on a *view* rather than a table — the lesson generalizes: a role's grant on a view's underlying table does **not** imply a grant on the view itself; a view is its own relation in Postgres's ACL system regardless of `security_invoker`. Fixed via migration `0008_grant_service_role_rating_current.sql`, and the forward-looking principle is now spelled out directly in `proof-os-schema.sql`'s comment above the four-view `GRANT` block, for whoever adds the next service-role reader of `docket`/`decision_calibration`/`habit_completion_7d`/`rating_current`.

**One documented, deliberately-deferred UX gap, not a regression:** `ReceiptMoment` (the Receipts full-screen takeover) is the app's first blocking overlay, and it has no dialog accessibility semantics — no `role="dialog"`, no focus trap, no Escape-to-dismiss, no hiding of backgrounded content from assistive tech. This was flagged during review as a real gap worth a dedicated follow-up. It was not fixed in this milestone, both because it isn't a regression from this codebase's existing (already minimal) accessibility investment, and because doing it properly deserves focused attention rather than a bolt-on fix squeezed into an unrelated task.

**Design decisions worth recording for whoever touches onboarding, the Receipts engine, or the Judgment Rating surfaces next:** onboarding's seed, live-wire, and micro decisions all reuse the exact `decision_entries` insert shape M3's `createAndSealDecision` already established, and the seed decision's grading reuses the unmodified `POST /decisions/:id/grade` endpoint — M5 needed zero changes to the Judgment Rating engine or its API surface to produce and grade a `seed`-tier decision for the first time. The Receipts engine runs synchronously on every Today-page load rather than via new cron/queue infrastructure, matching the experience doc's own delivery language rather than building ahead of what M6's notification outbox will eventually need.

# Milestone 6 — Notifications & Trust (brief)

**Detailed plan path:** `docs/superpowers/plans/2026-07-06-m6-notifications-trust.md`

- [x] **Step 0: Author the detailed plan.**
- [x] Execute it. — see "## M6 Completion Notes" below.

**Scope:** `notification_outbox` worker (cron/queue; retries with backoff; delivery audit — billing-grade per PRD NFR); template whitelist exactly as listed in the experience doc (artifact-only — the non-null `artifact_id` column enforces it); 1-push/day budget with digest collapse; Verdict Drops at the user's slot (default Thu 18:00 local, max 2/week, quotes past-you verbatim); quiet hours; "why this?" metadata; Comeback Protocol (day-7 assets message, month-boundary email, then silence); Monthly Proof Report email (number-first subject, sparse-month variant); Integrity Constitution onboarding screen; one-click full export (JSON) + granular delete (single entry, whole account).
**Acceptance:** notification integration tests prove the budget, whitelist, and quiet hours cannot be violated; export produces complete user data; deletes cascade correctly (verify against schema FKs).

## M7 Completion Notes

**Detailed plan:** `docs/superpowers/plans/2026-07-06-m7-launch-readiness.md`

M7 shipped deployment configuration for both apps, a real landing page, a login redesign, a bounded 3-mechanism motion pass, and the `ReceiptMoment` accessibility fix M5's completion notes flagged as a real gap needing dedicated attention. `apps/api` gained `render.yaml` (a Render Blueprint) targeting Render's free Node web service tier as a normal long-running process, chosen over adapting to Vercel/Netlify serverless functions specifically because their free-tier execution-time ceiling (~10s on Hobby tiers) is shorter than the AI/LLM calls `apps/api` already makes for checklist drafting, which routinely exceed that (the accepted tradeoff: a cold start after ~15 minutes idle, which a free tier doesn't avoid either way). `apps/web` gained a root `vercel.json` telling Vercel how to build a Next.js app living at `apps/web/` inside a pnpm workspace rather than at the repo root. Env-configurable CORS (`WEB_ORIGIN`, comma-separated) was added to `apps/api` via a new standalone `apps/api/src/configure-app.ts` rather than inlined in `main.ts` — every existing e2e spec in this repo builds its Nest app via `Test.createTestingModule({...}).createNestApplication()`, which never executes `main.ts`'s `bootstrap()`, so config added only inside `bootstrap()` would have been structurally untestable; extracting it into its own exported function is the reusable pattern for any future `main.ts`-only config. `docs/deployment.md` is a new from-scratch deployment guide (Render + Vercel + a hosted Supabase project) written for a human to actually execute the deployment this milestone makes possible. The guide deliberately does not touch `supabase/config.toml` for production redirect URLs — that file only governs `supabase start` locally and has zero effect on a hosted Supabase project, whose Auth → URL Configuration dashboard setting is the real (and separate) gate; this generalizes the exact bug class already in the project's bug list (a missing local redirect-URL entry once silently broke magic-link) to the hosted-project context, this time caught before it could bite rather than after. On the visual side, `apps/web` gained a real landing page for signed-out visitors, a login-page redesign, and three concrete new motion mechanisms (stagger-on-mount, scroll-linked reveal, tap feedback) demonstrated on the Today feed and Docket list — all reusing the exact easing curves and `glass`/`gradient-accent`/`gradient-text` classes already established in `today-view.tsx` and the onboarding step components, not a new animation style, and not a sitewide retrofit. `ReceiptMoment`'s full-screen takeover switched from a hand-rolled `<div>` overlay to a native `<dialog>` opened via `.showModal()`, closing the accessibility gap M5 flagged: this gets an implicit ARIA dialog role, browser-native focus trapping, and automatic `inert`-ing of the rest of the document for free, rather than hand-rolling any of it.

**Four real findings from code-quality review, continuing this project's practice of documenting real bugs found by testing/review rather than manufactured ones:**

1. Task 1 (CORS): `WEB_ORIGIN.split(',').map(s => s.trim())` didn't filter out empty strings produced by a trailing or leading comma. Fixed with `.filter(Boolean)`.
2. Task 3 (Vercel config): the plan's claim that "Vercel auto-activates Corepack from `packageManager`, no explicit `corepack enable` needed" was asserted without verification against a live Vercel deployment — exactly the class of unverified-platform-assumption mistake this project has been burned by before (Next.js's middleware→proxy rename, Supabase's PKCE default, the missing-GRANT default-ACL behavior, Supabase's asymmetric-JWT default, `packages/shared`'s ESM default, Gemini's restricted JSON Schema subset). Fixed defensively by adding `corepack enable &&` to `installCommand` regardless, mirroring `render.yaml`'s own pattern — harmless if the assumption holds, a real fix if it doesn't. **This remains unverified against a live Vercel build — a genuinely open item, not a closed one, since no Vercel account is connected yet.**
3. Task 4 (deployment guide): the guide never mentioned `PROVIDER_KEY_ENCRYPTION_KEY` at all, even though `render.yaml` requires it and `apps/api`'s `EncryptionService` throws on boot without a valid one — a critical gap in a guide whose entire purpose is letting a human deploy without missing a step. The guide also miscounted "5 Supabase values" when only 4 are Supabase-sourced. Both fixed.
4. Task 7 (`ReceiptMoment`): the original comment claimed that removing a `<dialog>` from the DOM handles focus-restoration "for free" — not true; focus-restoration is part of the dialog's `close()` algorithm specifically, not its removal steps, so it silently never fired on the last queued receipt's dismissal (the component only ever unmounted, never called `.close()`). Fixed by calling `dialogRef.current?.close()` explicitly in `dismiss()` before advancing or emptying the queue.

**What did not happen in M7, stated explicitly so it isn't assumed later:** no actual deployment occurred — everything shipped here is configuration and documentation making a real deployment possible, not a live one. There is still no GitHub remote, no hosted Supabase project, no Render account, and no Vercel account connected. The Vercel Corepack assumption (finding #2 above) remains unverified against a real build. M4 continuation, M5 continuation, and M6 (Notifications & Trust) are completely untouched by this milestone.

98 tests passing workspace-wide (27 `packages/shared` + 37 `apps/web` + 34 `apps/api`); `pnpm -r build` clean across all three packages.

## M5 Continuation Completion Notes

**Detailed plan:** `docs/superpowers/plans/2026-07-06-m5-continuation.md`

This closes all five items M5's own completion notes listed as explicitly deferred. Every spec ambiguity that caused the original deferral got a concrete, stated resolution rather than a silent guess:

1. **Receipts "trend crossing"** — "sustained 3 days" is resolved as the crossing condition (trailing-7-day mean vs. trailing-90-day mean by ≥0.75σ) holding independently on each of the last 3 calendar days ending today, each computing its own trailing windows as of that day. Implementing this surfaced a real, previously-latent bug before it could ever bite: `alreadyFiredFor`'s dedupe query had no `kind` filter, so once a second metric-level rule existed, one rule firing on today's entry would have made the *other* rule wrongly read as "already fired" for the same entry. Fixed by threading `kind` through `alreadyFiredFor` (and widening `underMonthlyCap`/`insertReceipt`'s `sourceType` union to include `'checklist'` for the next item). `underMonthlyCap` deliberately stays kind-agnostic — "≥2 receipts per metric per month" is a per-metric cap across all rule types combined, not per rule type, per the experience doc's plain wording.
2. **Checklist monthly-completion-rate personal record** — the denominator is resolved as calendar days elapsed so far in the month, from whichever is later of the month's start or the checklist's `created_at`, through today; the numerator is distinct completed run dates in that range. `receipts.source_type`'s CHECK constraint needed widening (migration `0009`) to allow `'checklist'` alongside `'metric'`/`'habit'`.
3. **Archetype-driven personalization** split into two pieces once it became clear `users.archetype` is deliberately free text (not an enum — see its own column comment), so there's no stored archetype ID to map from: checklist-template ranking matches by exact string against the six known "Pick Your Proof" card copies (`apps/web/src/lib/archetype-personalization.ts`), with the one card that has no defensible best-fit template (its problem is follow-through on *any* checklist, not a particular one) explicitly left at default order rather than a forced pick. AI tone variation is more robust — it prepends archetype context to the checklist-drafting prompt as free text, so it works for predefined *and* custom archetypes alike, unlike the template ranking.
4. **Full onboarding resumability** — a new nullable `users.onboarding_current_step` column, written on every step transition, read as authoritative when present and falling back to M5's derived-state heuristic otherwise (for accounts that started onboarding before this column existed).
5. **Per-domain calibration breakdown** — no longer permanently blocked. A new nullable `decision_entries.domain` column (fixed 5-value set: work/financial/relationship/health/other — the experience doc doesn't specify one, so this plan proposes it explicitly) is now added to the seal-immutability trigger alongside `confidence_pct`/`expected_outcome`/`chosen_option`, and a new `decision_calibration_by_domain` view mirrors `decision_calibration`'s shape, grouped by domain instead of confidence bucket. Domain is required on the manual decision-capture form (`/decisions/new`) only — onboarding's seed/live-wire/micro decisions stay frictionless and uncategorized (`domain = NULL`) by design, shown as unclassified in the breakdown.

**One real bug caught before it ever shipped**, continuing the pattern M3 first established (recognizing a bug class from a prior milestone before it bites, not just after): the new `decision_calibration_by_domain` view's `GRANT` initially followed `decision_calibration`'s exact pattern (`authenticated` only, on the stated assumption that no `service_role` reader exists for it) — but this plan's own Task 8 e2e test reads the view via the service-role admin client, directly contradicting that assumption. Verified live via `SET ROLE service_role` before committing (confirmed `permission denied`), fixed by adding the `service_role` grant to both the migration and `proof-os-schema.sql`, then re-verified. This is the fourth occurrence of this project's most-repeated bug class (missing GRANT) and the second on a view rather than a table (after `rating_current` in M5) — caught this time during implementation itself, not by a later review pass or a silent production failure.

**Discipline notes for whoever touches Receipts or decision capture next:** a metric can now independently qualify for new-90-day-max, trend-crossing, both, or neither on the same day's entry — `evaluate()`'s metric loop uses two independent `if` blocks rather than an early `continue`, specifically so trend-crossing is never silently skipped just because new-max didn't fire (an early draft of this plan's own e2e test data had exactly this class of bug baked into its numbers — a smoothly-ramping value sequence that looked like it should clear the new-max sigma bar but didn't once the mixed-window variance was actually computed; caught by hand-verifying the arithmetic rather than trusting the plan text, and fixed by using a flat elevated plateau plus a sharp spike instead). `domain` is immutable post-seal for the same honesty reason `confidence_pct`/`expected_outcome`/`chosen_option` already are — letting it change after grading would let a user quietly reclassify a loss out of a domain's average.

121 tests passing workspace-wide (27 `packages/shared` + 47 `apps/web` + 47 `apps/api` unit + 35 `apps/api` e2e); `pnpm -r build` clean across all three packages.

## M6 Completion Notes

**Detailed plan:** `docs/superpowers/plans/2026-07-06-m6-notifications-trust.md`

M6 ships the `notification_outbox` table's application layer — schema-complete since M0, unused by any code until now. No new queue infrastructure: `apps/api` is a single long-running NestJS process (confirmed by M7's Render deployment choice), so `@nestjs/schedule`'s in-process `@Cron` is the dispatcher, not Redis/BullMQ. The bigger architectural call: **producers and dispatch collapse into one periodic reconciliation tick** rather than a scheduler that computes future timestamps — every ~15 minutes, for each notifications-enabled user, if the current instant isn't in quiet hours and no outbox row exists yet for "today," a priority-ordered producer chain (Comeback Protocol → Verdict Drop → checklist-in-progress → ring-expiring → Monthly Proof Report) runs and inserts at most one row with `scheduled_for = now()`, which is then dispatched immediately. This sidesteps quiet-hours-across-midnight timestamp arithmetic entirely: a producer that finds itself inside quiet hours does nothing this tick and is simply re-evaluated next tick. `NotificationSender` is a pluggable interface with a logging stub as the only registered implementation — there is no push-notification infrastructure (no service worker, no VAPID keys, no subscription storage in `apps/web`) and no email-provider account connected in this environment, the same class of external-account gap M7 hit for Render/Vercel/hosted Supabase. Every producer, the budget/whitelist/quiet-hours/mute rules, and the dispatcher's retry/audit bookkeeping are real and live-tested; only the final "call a real provider" step is stubbed. A manually-triggerable `POST /notifications/dispatch`, guarded by a shared secret rather than a user JWT, exists alongside the in-process `@Cron` specifically because Render's free tier (M7's chosen host) spins the process down after ~15 minutes idle, and a sleeping process's cron does not fire — `docs/deployment.md` now documents pointing a free external uptime-pinger at this endpoint as the real-world reliability fix.

**Judgment calls made explicit, matching this project's established ambiguity-resolution pattern:** Verdict Drops replace daily verdict-due pushes entirely (exactly one weekly evaluation point per user, collapsing all due decisions into T1/T2; a second mid-week catch-up drop for large backlogs is deferred rather than guessed at, since the spec doesn't define a concrete second-drop trigger); T3/T4 (weekly review ready) can't be built for real since `weekly_reviews` rows are never created by any existing code path — this is the same M4-continuation deferral surfacing again, not new scope lost; per-trigger mute storage (`user_settings.muted_templates TEXT[]`) had to be added since the schema's own comment anticipated it but never materialized a column; Comeback Protocol's "day 7" is measured from `user_streaks.last_qualifying_date` (last real act, not last app open, per Product Law 1); T7/T8 reference `user_streaks` as their artifact since a comeback message isn't always anchored to one specific decision.

**Two real bugs caught live, both before or during implementation rather than after:**
1. **A fifth occurrence of this project's most-repeated bug class (missing `GRANT`), and the third on a view**: `docket` had a `service_role` GRANT gap identical in shape to `rating_current` (M5) and `decision_calibration_by_domain` (M5 Continuation) — 0008's own comment had explicitly noted `docket` had "no service_role reader yet," which stopped being true the moment the Verdict Drop producer became the first service-role code path to read it. Confirmed live via a direct query returning Postgres `42501`, fixed via `supabase/migrations/0013_grant_service_role_docket.sql`.
2. **`AccountService.exportData()`'s naive `user_id`-column assumption was wrong for two tables**: `checklist_items` only carries `checklist_id`, `metric_entries` only carries `metric_definition_id` — querying either with `.eq('user_id', ...)` fails with Postgres `42703`, and the original code discarded that error via `data ?? []`, meaning both tables would have silently exported as empty arrays forever, exactly the "swallowed Supabase error reads as success" shape as the `.contains()`/JSONB bug from M5. Fixed by routing both through their parent table's id list and by throwing on every export query's error instead of discarding it, with new e2e assertions seeding rows in both tables to prevent silent regression.

**A subtle double-fire bug caught during self-review, not by a failing test someone else wrote:** Comeback Protocol (day 7) and the Monthly Proof Report (1st of the month) are each independently "ungated by the daily budget" for good reason (an absent user has no competing same-day producer; a monthly report shouldn't wait for a quiet inbox) — but nothing stopped both from firing in the same tick for a user whose 7th absence day happened to land on the 1st of a month, violating the architecture's own "at most one row per tick" invariant. Fixed by having the Comeback Protocol producer report whether it fired and skipping the Monthly Proof Report that same tick if so; proved live with a frozen-clock e2e test targeting that exact coincidence.

**What did not happen in M6, stated explicitly:** no real push or email delivery — `ConsoleNotificationSender` is a logging stub, and connecting a real provider (web push subscriptions + a service worker, or an email API key) is a separate, external-account-gated decision, same as M7's undeployed Render/Vercel/Supabase accounts. T3/T4 (weekly review notifications) remain undeliverable until M4 continuation ships the weekly-review UX that would populate `weekly_reviews` rows. A second mid-week Verdict Drop for large backlogs is deferred, not built.

152 tests passing workspace-wide (27 `packages/shared` + 47 `apps/web` + 51 `apps/api` unit + 46 `apps/api` e2e); `pnpm -r build` clean across all three packages.

---

## M4 Continuation — AI Interviews & Week Cards Completion Notes

**Detailed plan:** `docs/superpowers/plans/2026-07-07-m4-ai-interviews-week-cards.md`

This is the first of two plans that together close out M4 (see "What's Remaining" — the sibling plan `2026-07-07-m4-insights-adapters-delivery.md` covers scheduled insight mining, live-verifying the four remaining LLM adapters, and connecting a real push/email provider). This plan ships the two AI-conducted interview flows and Week Card composition/rendering/export — the "five moments" completion, since the Week Card is the one moment never built until now.

**The shared conversation-orchestration service (`apps/api/src/modules/ai/conversation.service.ts`) is the load-bearing new piece.** It manages an `ai_review_sessions` row from creation through completion, calls `adapter.converse()` per turn, and — the first explicit judgment call — re-persists the full serialized transcript after every turn rather than adding a per-message table, because `ai_review_sessions.transcript` is a single flat `TEXT` column (schema-complete since M0; "turn-by-turn persistence" per the AI architecture doc §5 is satisfied by re-saving `JSON.stringify(messages)` each turn). The second judgment call is **interview completion detection**: the model emits a literal `[READY_TO_EXTRACT]` marker in its response (stripped before display), with a fixed 12-user-turn ceiling as a safety valve — chosen over a user-tapped "I'm done" button because the interview should feel led, not abandoned to the user to end. The service is deliberately schema-agnostic: `completeAndExtract` takes the JSON schema as a parameter and runs one automatic repair re-prompt on `SchemaValidationError` (reusing the exact error types M4's checklist-draft flow established), so the same service backs both interviews. Both interview UIs use SSE plumbing (`apps/web` ↔ `apps/api`); since `converse()` is buffered (single yield — true token-by-token streaming is explicitly deferred by the AI architecture doc §7's own "buffered… in this milestone" language, not a gap this plan introduced), the SSE endpoint legitimately emits one token event followed by done rather than faking token chunking.

**Citation verification (`citation-verification.service.ts`) is the "model proposes, deterministic code verifies" pattern reused structurally** from M5 Receipts / M6 Comeback: every `{entry_type, entry_id, quote}` the model returns must independently resolve to a user-owned row AND (for the text-bearing entry types) the quote must actually appear in that row's text columns — case-insensitive substring. The identity-sentence ≥2-verified-citations rule is enforced here in code, never trusted from the model. The weekly-review and decision-capture flows and the Week Card composer all call it with the identical signature.

**Decision capture ends in the existing, unmodified seal flow.** The interview's extracted `confidence_pct` is only a draft default for the slider; the immutable-once-sealed values (confidence %, expected outcome — Product Law 4) are set by the user's final confirmation on a confirm-and-seal screen that calls the untouched `createAndSealDecision` action (M3, extended by M5-cont's `domain`) with the same argument shape the manual form uses. Verified `apps/web/src/lib/actions/decisions.ts` is not in either commit's diff.

**Week Card composition** (`week-cards/week-card.service.ts`, run at weekly-review completion via `POST /week-cards/compose`) computes the EVIDENCE panel from the same tables the Ring/Receipts engines query, lifts one verbatim RECEIPT quote from the user's own logged wins/promises, and includes the IDENTITY sentence only when ≥2 citations verify. The `variant: 'hard_week'` threshold is an explicit judgment call: it fires when fewer than half of kept+broken promises were kept **OR** there were zero wins — either alone is enough, so a genuinely thin week gets honest framing instead of a falsely upbeat `standard` card. **Week Card image export uses the native browser Canvas 2D API** (`canvas.toBlob()` → 1080×1350 PNG, deliberately ink-on-paper off-white/dark, a departure from the app's dark theme so the artifact reads like a printed receipt) — no image-generation dependency was added, matching this project's minimal-new-dependency bias (M7's native `<dialog>` over a focus-trap lib was the same call). **The Judgment Rating never appears on the exported image** (Integrity Constitution: never social) — confirmed absent from the canvas draw code.

**Three deviations from the plan's literal code, each an improvement the plan itself flagged or the toolchain forced:** (1) `WeekCardService` derives its week bounds with the app's UTC-safe `addDaysToKey` instead of the plan's server-local `new Date().setDate(...)`, and uses an exclusive next-day bound on the `reviewed_at` timestamptz count so a same-day Sunday grade isn't dropped — plus it throws on every query error instead of discarding it. (2) The weekly-review manifest builder drops the plan's deliberately-flagged dead placeholder metrics query and fetches through `metric_definitions` first (the documented M6 export-bug lesson: `metric_entries` has no `user_id`). (3) The two weekly-review server actions compute day boundaries from the user's stored `users.timezone` + `todayKeyInTimezone`, never server-local time (this machine is UTC+5:30; the project has hit this off-by-a-day class twice). JSX text quotes were escaped as `&quot;` in two components to satisfy `next build`'s `react/no-unescaped-entities` rule.

**One real bug caught live by the full-suite run, not by a code change:** four M6 notification e2e tests silently assumed the suite runs outside the default 22:00–08:00 UTC quiet-hours window — they insert no quiet-hours override and expect a produced row, so they fail whenever run overnight UTC (which is daytime IST, i.e. normal working hours on this machine). Surfaced when the full `apps/api` e2e ran at 01:08 UTC and exactly those four failed with "expected length 1, received 0." Fixed by pinning a never-quiet window (`quiet_hours_start === quiet_hours_end`, which `isWithinQuietHours` treats as never quiet) on each positive assertion. This is a test-hardening fix in M6's suite, not a product regression — the producers themselves were behaving correctly (correctly staying silent during quiet hours).

**week_cards had correct GRANTs already** — the service-role write succeeded on first try, so this was NOT a sixth occurrence of the missing-GRANT bug class. `week_cards` was in the original M0 schema migration (the bug class has only ever hit tables/views added later), consistent with the pre-planning live check that `weekly_reviews`/`week_cards`/`ai_insights` all had correct grants.

**What this plan does NOT close:** scheduled insight mining, the four non-Gemini adapters' live verification, and real push/email delivery — all in the sibling plan. M4 is not fully done until that ships.

181 tests passing workspace-wide (27 `packages/shared` + 47 `apps/web` + 55 `apps/api` unit + 52 `apps/api` e2e); `pnpm -r build` clean across all three packages.

---

## M4 Continuation — Insights, Adapters & Delivery Completion Notes

**Detailed plan:** `docs/superpowers/plans/2026-07-07-m4-insights-adapters-delivery.md`

The second and final plan closing out M4. With this, **Milestone 4 — and the entire project's original scope — is complete**, modulo the account-gated items explicitly listed at the end of this section.

**A real gap found during planning, not by a failing test:** the M6 dispatcher's `dispatchPending()` selected `id, channel, template_key, payload, attempts` but not `user_id`, and `NotificationToSend` had no `userId` field — so no real sender could ever look up *who* to deliver to (which push subscriptions, which email). Fixed first (Task 1): widened the interface and the select, threaded `row.user_id` through. The existing `notifications.e2e-spec.ts` never asserted on what was passed to the sender, so this was invisible until a real sender needed it.

**Scheduled insight mining (`InsightMiningService`, weekly `@Cron`)** reuses the "model proposes, deterministic code verifies" spine established by M5 Receipts and Plan A's citation verification. Tier selection is pure and unit-tested (`insight-tiers.ts`): `eligibleTier(accountAgeDays)` walks the §6 data-volume ladder (descriptive < 28 days, correlational ≥ 28, contextual ≥ 56, longitudinal ≥ 90), and `clearsCitationBar(n)` is the ≥ 2 gate. The service tries the highest tier the account's age qualifies for and falls through to lower tiers if a higher one's citations don't verify, picking the strongest candidate that actually clears the evidence bar; if nothing clears it, no row is written and the UI's own fallback copy runs — silence is correct, exactly the Receipts-engine precedent. The AI's proposed `{entry_type, entry_id, quote}` citations are re-verified against real user-owned rows by the shared `CitationVerificationService` before anything persists.

**A stated, bounded deferral inside Task 3 (not a silent gap):** the finer-grained §6 "statistical floors" — hedged language and confidence intervals specifically for decision-calibration buckets between n=5 and n=10 — are deferred. Building them would require computing calibration buckets identically to the existing `decision_calibration` view's own logic and cross-referencing bucket size *before* prompting the model; this milestone's mining prompt instead asks the model to propose freely and relies entirely on citation verification as the gate, which is a real, working, honest implementation of §6's core requirement (verified citations, never trusted model output). `BUCKET_FIRE_FLOOR`/`BUCKET_HEDGE_FLOOR` are exported from `insight-tiers.ts` for that future refinement.

**Real push + email delivery (Task 5) replaces M6's `ConsoleNotificationSender` logging stub** with a `RealNotificationSender` that routes push → `WebPushSender` (the `web-push` library, VAPID-based Web Push — chosen because it needs no third-party account, just a generated keypair) and email → `ResendEmailSender` (Resend, chosen as the minimal-setup transactional email API). Push subscriptions are stored in a new `push_subscriptions` table (migration 0014, one row per browser/device) written by a new `POST /push-subscriptions` controller, with a service-worker + `PushManager.subscribe` opt-in on the Settings screen.

**Three real bugs / gaps caught live during Task 4/5, in the project's own tradition:**
1. **A sixth would-be occurrence of the missing-`GRANT` bug class, caught before it shipped.** `push_subscriptions`'s migration initially granted `service_role` only `SELECT`, but the subscription controller upserts via the service-role `SupabaseService` client — a service-role `INSERT`/`UPDATE` with SELECT-only grant fails with Postgres `42501`. Diagnosed from the data-access shape before running the e2e, fixed to `GRANT SELECT, INSERT, UPDATE ON push_subscriptions TO service_role`, then proven live with a `SET ROLE service_role` insert probe returning a foreign-key violation (`23503`, grant fine) rather than `42501`. `ai_insights` was probed the same way and was already correct (it was in the M0 schema).
2. **Both real senders threw at construction when their keys were unset, crashing NestJS DI and taking down 15 of 17 e2e suites.** `web-push`'s `setVapidDetails('', '')` and `new Resend('')` both throw on empty credentials — and this environment (and any deploy before the operator sets the keys) has them empty. Fixed by guarding construction: each sender is inert-but-registered when unconfigured and returns `{ ok: false, error }` from `send()` rather than throwing, so the dispatcher's existing retry/backoff handles it and the app boots fine with no notification credentials. This is the load-bearing reason the app deploys cleanly before any push/email account exists.
3. **Silent-error hardening:** both senders now surface their Supabase lookup `error` instead of letting a failed query masquerade as "no subscription"/"no email on file" — the same swallowed-error shape this project has been bitten by repeatedly.

**Adapter live-verification (Task 6) ships scaffolding, honestly not proof.** Four e2e specs (`anthropic-live`, `openai-live`, `openrouter-live`, `custom-endpoint-live`) mirror the Gemini live spec's `maybeDescribe = KEY ? describe : describe.skip` pattern, one `TEST_*_API_KEY` each (the custom endpoint additionally requires `TEST_CUSTOM_ENDPOINT_BASE_URL`). **This task's verified acceptance is that all four skip cleanly with no key set** (confirmed live: `4 skipped, 0 of 4 total`), not "four more providers proven live" — that needs real account keys this plan cannot supply, the same external-account gap as the deployment's Render/Vercel/Resend setup. The scaffolding makes each a same-day task the moment a key is available.

**What is account-gated and genuinely remains (nothing else does):** live-verifying the four non-Gemini adapters against real provider keys; and connecting real Resend + VAPID credentials in a deployed environment (the code is done and fails gracefully without them; `docs/deployment.md` §6 documents the exact env vars and the no-account `npx web-push generate-vapid-keys` step). Both are operator actions, not remaining engineering.

188 tests passing workspace-wide (27 `packages/shared` + 47 `apps/web` + 60 `apps/api` unit + 54 `apps/api` e2e), plus 4 adapter-live e2e suites skipping cleanly; `pnpm -r build` clean across all three packages.

---

## Self-Review Notes (author)

- Spec coverage: M0–M6 map to spec §3 (three numbers: M2/M3; five moments: M3/M4/M5), §4 (tokens: M0 Task 7), §5 (M6), §6 (M4), §8 phasing (Phase-0 items all covered; Phase-1+ intentionally not planned yet).
- The rating/streak engines carry complete code here because they are the product's load-bearing math; app-layer milestones are briefs by design (each gets its own full plan at execution time — this keeps every plan document within a context window, per the scope-check rule).
- Type consistency: `updateRating`/`computeStreak`/`stakePreview`/`tierFor` signatures used in M2–M4 briefs match Task 3–4 definitions.
