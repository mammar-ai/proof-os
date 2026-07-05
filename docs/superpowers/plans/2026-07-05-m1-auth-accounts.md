# Milestone 1 — Auth & Accounts Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Wire real Supabase Auth (email magic link) into Proof OS — a working login round-trip, an auto-created user profile, a JWT-verifying guard in the NestJS API, and RLS proven to isolate every user-scoped table shape in the schema.

**Architecture:** Two different write paths, matching the schema's own documented RLS design (`proof-os-schema.sql` file header, convention 2):
- **Owner-CRUD tables** (`users`, `user_settings`, and later checklists/habits/decisions in M2-M3) are written **directly by the Next.js app**, using a Supabase client authenticated as the signed-in user (via `@supabase/ssr`), relying on Postgres RLS for isolation — this is what the schema comment means by "tables the user edits directly." Next.js Server Actions do these writes server-side (never exposing the anon key's session token handling to client bundles beyond what Supabase's browser client already needs).
- **Owner-READ system-computed tables** (`rating_state`, `user_streaks`, etc.) are written only by the NestJS backend using the service-role key — M1 doesn't write to any of these yet, but it builds the **`SupabaseAuthGuard`** those future endpoints need to verify who's asking.
- The `public.users` / `public.user_settings` rows are created by a **Postgres trigger** on `auth.users` insert (the standard Supabase pattern) rather than application code remembering to call a bootstrap endpoint — this guarantees the row exists no matter how a user ends up authenticated. A trigger has no HTTP context, so it can't know the browser's timezone; the client PATCHes that in as a second step right after login.

**Tech Stack:** `@supabase/ssr` + `@supabase/supabase-js` (web), `@supabase/supabase-js` + `jsonwebtoken` + `@nestjs/config` (api), Vitest (added to `apps/web` in this milestone), Jest e2e (`apps/api`).

---

## Before You Start

Read the local Supabase credentials from `supabase status -o json` (or re-run `supabase start` — it's idempotent and reprints them). You'll need `API_URL`, `ANON_KEY`, `SERVICE_ROLE_KEY`, and `JWT_SECRET` for the `.env` files in Task 1. These are throwaway local-dev values, safe to put in gitignored `.env` files (never committed — `.gitignore` already excludes `.env*` except `.env.example`).

## File Structure

```
apps/web/
├── src/
│   ├── proxy.ts                            # session cookie refresh + route protection (Next.js 16 renamed "middleware" -> "proxy")
│   ├── lib/
│   │   ├── supabase/client.ts              # browser Supabase client
│   │   ├── supabase/server.ts              # server Supabase client (cookies-based)
│   │   ├── settings-validation.ts          # pure validation (rest days max 2, etc.)
│   │   └── actions/settings.ts             # server actions: updateUserSettings, updateTimezone
│   ├── app/
│   │   ├── login/page.tsx                  # magic-link sign-in form
│   │   ├── auth/callback/route.ts          # PKCE code exchange
│   │   └── settings/page.tsx               # server component, reads user_settings
│   └── components/
│       ├── settings-form.tsx               # client component, edits user_settings
│       └── sync-timezone.tsx               # client component, PATCHes browser tz once
├── test/integration/magic-link.test.ts     # real auth round-trip via local Mailpit
└── vitest.config.ts                        # new — web had no test runner after M0

apps/api/
├── src/modules/auth/
│   ├── supabase-auth.guard.ts              # verifies Supabase JWT
│   ├── supabase-auth.guard.spec.ts
│   └── current-user.decorator.ts
├── src/modules/users/users.controller.ts   # protected GET /users/me
├── test/users.e2e-spec.ts
└── test/rls/rls.e2e-spec.ts                # cross-user isolation, 4 table-shape patterns

supabase/migrations/0002_handle_new_user.sql # auth.users trigger -> public.users + user_settings
```

---

### Task 1: Environment variables and dependencies

**Files:**
- Modify: `.env.example` (repo root, already exists)
- Create: `apps/web/.env.local`, `apps/api/.env` (both gitignored, never committed)
- Modify: `apps/web/package.json`, `apps/api/package.json`

- [ ] **Step 1: Get local Supabase credentials**

Run: `supabase status -o json`
Expected: JSON containing `API_URL` (`http://127.0.0.1:54331`), `ANON_KEY`, `SERVICE_ROLE_KEY`, `JWT_SECRET`. Copy these four values — you'll paste them into the two `.env` files below.

- [ ] **Step 2: Create `apps/web/.env.local`**

```dotenv
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54331
NEXT_PUBLIC_SUPABASE_ANON_KEY=<ANON_KEY from step 1>
```

- [ ] **Step 3: Create `apps/api/.env`**

```dotenv
SUPABASE_URL=http://127.0.0.1:54331
SUPABASE_ANON_KEY=<ANON_KEY from step 1>
SUPABASE_SERVICE_ROLE_KEY=<SERVICE_ROLE_KEY from step 1>
SUPABASE_JWT_SECRET=<JWT_SECRET from step 1>
```

- [ ] **Step 4: Install web dependencies**

```bash
pnpm --filter @proof-os/web add @supabase/ssr @supabase/supabase-js
pnpm --filter @proof-os/web add -D vitest
```

- [ ] **Step 5: Install api dependencies**

```bash
pnpm --filter @proof-os/api add @supabase/supabase-js jsonwebtoken @nestjs/config
pnpm --filter @proof-os/api add -D @types/jsonwebtoken
```

- [ ] **Step 6: Verify install**

Run: `pnpm install`
Expected: completes with no errors.

- [ ] **Step 7: Commit**

```bash
git add apps/web/package.json apps/api/package.json pnpm-lock.yaml
git commit -m "chore(m1): add Supabase auth + testing dependencies"
```

(`.env.local` and `.env` are gitignored — do not add them.)

---

### Task 2: `handle_new_user` migration

**Files:**
- Create: `supabase/migrations/0002_handle_new_user.sql`
- Modify: `proof-os-schema.sql` (append the same trigger, so the canonical file stays the full picture)

- [ ] **Step 1: Write the migration**

`supabase/migrations/0002_handle_new_user.sql`:

```sql
-- ============================================================================
-- AUTO-CREATE public.users + public.user_settings ON SIGNUP
-- ============================================================================
-- Standard Supabase pattern: a trigger on auth.users guarantees the profile
-- row exists no matter how the user authenticates (magic link today, OAuth
-- later) — application code never has to remember to call a "bootstrap"
-- endpoint. SECURITY DEFINER is required because the trigger fires as part
-- of an insert into auth.users (a different role) and must be able to write
-- into public.users/user_settings despite RLS.
--
-- A trigger has no HTTP context, so it cannot know the browser's timezone.
-- timezone stays at its column default ('UTC') here; the client PATCHes the
-- real value in immediately after login (see updateTimezone server action).
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.users (id, email)
  VALUES (new.id, new.email);

  INSERT INTO public.user_settings (user_id)
  VALUES (new.id);

  RETURN new;
END;
$$;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
```

- [ ] **Step 2: Apply it**

Run: `supabase db reset`
Expected: `Applying migration 0001_init.sql... Applying migration 0002_handle_new_user.sql...` with no errors.

- [ ] **Step 3: Verify the trigger fires**

Run:
```bash
docker exec supabase_db_proof-os psql -U postgres -c "
  select rolname from pg_roles where rolname = 'supabase_auth_admin';
" 2>&1
docker exec supabase_db_proof-os psql -U postgres -c "
  select count(*) from information_schema.triggers where trigger_name = 'on_auth_user_created';
"
```
Expected: the second query returns `count = 1`.

- [ ] **Step 4: Append the same block to the canonical schema file**

Add the identical `CREATE OR REPLACE FUNCTION public.handle_new_user()` and `CREATE TRIGGER on_auth_user_created` block to `proof-os-schema.sql`, placed directly after the `users` table definition (so the canonical file matches what migrations actually apply — this is the rule stated in `CLAUDE.md`: "Migrations copy from this").

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/0002_handle_new_user.sql proof-os-schema.sql
git commit -m "feat(db): auto-create users + user_settings rows on signup"
```

---

### Task 3: Supabase client helpers + middleware (web)

**Files:**
- Create: `apps/web/src/lib/supabase/client.ts`
- Create: `apps/web/src/lib/supabase/server.ts`
- Create: `apps/web/src/middleware.ts`

- [ ] **Step 1: Browser client**

`apps/web/src/lib/supabase/client.ts`:

```ts
import { createBrowserClient } from "@supabase/ssr";

export function createClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  );
}
```

- [ ] **Step 2: Server client**

`apps/web/src/lib/supabase/server.ts`:

```ts
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

export async function createClient() {
  const cookieStore = await cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options),
            );
          } catch {
            // Called from a Server Component render (not an action/route
            // handler) — safe to ignore because middleware refreshes the
            // session on every request anyway.
          }
        },
      },
    },
  );
}
```

- [ ] **Step 3: Middleware (session refresh + route protection)**

`apps/web/src/middleware.ts`:

```ts
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user && request.nextUrl.pathname.startsWith("/settings")) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }

  return response;
}

export const config = {
  matcher: ["/settings/:path*"],
};
```

- [ ] **Step 4: Verify it builds**

Run: `pnpm --filter @proof-os/web build`
Expected: builds clean (these files aren't exercised by any page yet, but must type-check).

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/lib/supabase apps/web/src/middleware.ts
git commit -m "feat(web): Supabase client helpers and session middleware"
```

---

### Task 4: Login page + magic-link callback

**Files:**
- Create: `apps/web/src/app/login/page.tsx`
- Create: `apps/web/src/app/auth/callback/route.ts`

- [ ] **Step 1: Login page**

`apps/web/src/app/login/page.tsx`:

```tsx
"use client";

import { useState, type FormEvent } from "react";
import { createClient } from "@/lib/supabase/client";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: `${window.location.origin}/auth/callback` },
    });
    if (error) setError(error.message);
    else setSent(true);
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-4 px-5">
      <h1 className="text-2xl font-semibold text-ink">Sign in to Proof OS</h1>
      {sent ? (
        <p className="text-sm text-ink-muted">
          Check {email} for a sign-in link.
        </p>
      ) : (
        <form onSubmit={handleSubmit} className="flex flex-col gap-3">
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            className="glass rounded-xl px-4 py-3 text-sm text-ink outline-none"
          />
          <button
            type="submit"
            className="gradient-accent rounded-xl py-3 text-sm font-medium text-bg"
          >
            Send magic link
          </button>
          {error && <p className="text-sm text-rating-down">{error}</p>}
        </form>
      )}
    </main>
  );
}
```

- [ ] **Step 2: Callback route handler**

`apps/web/src/app/auth/callback/route.ts`:

```ts
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const next = searchParams.get("next") ?? "/settings";

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return NextResponse.redirect(`${origin}${next}`);
    }
  }

  return NextResponse.redirect(`${origin}/login?error=auth`);
}
```

- [ ] **Step 3: Verify it builds**

Run: `pnpm --filter @proof-os/web build`
Expected: builds clean; `/login` and `/auth/callback` appear in the route list.

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/app/login apps/web/src/app/auth
git commit -m "feat(web): magic-link login page and callback route"
```

---

### Task 5: Vitest for `apps/web` + settings validation (TDD)

**Files:**
- Create: `apps/web/vitest.config.ts`
- Create: `apps/web/src/lib/settings-validation.ts`
- Test: `apps/web/test/settings-validation.test.ts`
- Modify: `apps/web/package.json` (add `"test": "vitest run"`)

- [ ] **Step 1: Vitest config**

`apps/web/vitest.config.ts`:

```ts
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    environment: "node",
  },
});
```

- [ ] **Step 2: Add the test script**

In `apps/web/package.json`, add to `"scripts"`:

```json
"test": "vitest run"
```

- [ ] **Step 3: Write the failing test**

`apps/web/test/settings-validation.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { validateRestDays } from "../src/lib/settings-validation";

describe("validateRestDays", () => {
  it("accepts zero, one, or two ISO weekdays", () => {
    expect(validateRestDays([])).toEqual({ ok: true });
    expect(validateRestDays([6])).toEqual({ ok: true });
    expect(validateRestDays([6, 7])).toEqual({ ok: true });
  });

  it("rejects more than two rest days", () => {
    expect(validateRestDays([1, 2, 3])).toEqual({
      ok: false,
      error: "At most 2 rest days are allowed.",
    });
  });

  it("rejects weekday numbers outside 1-7", () => {
    expect(validateRestDays([0])).toEqual({
      ok: false,
      error: "Rest days must be ISO weekday numbers (1=Mon..7=Sun).",
    });
    expect(validateRestDays([8])).toEqual({
      ok: false,
      error: "Rest days must be ISO weekday numbers (1=Mon..7=Sun).",
    });
  });

  it("rejects duplicate weekday numbers", () => {
    expect(validateRestDays([6, 6])).toEqual({
      ok: false,
      error: "Rest days cannot repeat.",
    });
  });
});
```

- [ ] **Step 4: Run test to verify it fails**

Run: `pnpm --filter @proof-os/web test`
Expected: FAIL — `../src/lib/settings-validation` not found.

- [ ] **Step 5: Implement**

`apps/web/src/lib/settings-validation.ts`:

```ts
export type ValidationResult = { ok: true } | { ok: false; error: string };

/** Mirrors the CHECK constraints on user_settings.rest_days in proof-os-schema.sql. */
export function validateRestDays(days: number[]): ValidationResult {
  if (days.length > 2) {
    return { ok: false, error: "At most 2 rest days are allowed." };
  }
  if (days.some((d) => d < 1 || d > 7)) {
    return {
      ok: false,
      error: "Rest days must be ISO weekday numbers (1=Mon..7=Sun).",
    };
  }
  if (new Set(days).size !== days.length) {
    return { ok: false, error: "Rest days cannot repeat." };
  }
  return { ok: true };
}
```

- [ ] **Step 6: Run test to verify it passes**

Run: `pnpm --filter @proof-os/web test`
Expected: PASS, 4 tests.

- [ ] **Step 7: Commit**

```bash
git add apps/web/vitest.config.ts apps/web/package.json apps/web/src/lib/settings-validation.ts apps/web/test/settings-validation.test.ts
git commit -m "test(web): add Vitest runner + rest-days validation (TDD)"
```

---

### Task 6: Settings page (read + edit `user_settings`)

**Files:**
- Create: `apps/web/src/lib/actions/settings.ts`
- Create: `apps/web/src/app/settings/page.tsx`
- Create: `apps/web/src/components/settings-form.tsx`
- Create: `apps/web/src/components/sync-timezone.tsx`

- [ ] **Step 1: Server actions**

`apps/web/src/lib/actions/settings.ts`:

```ts
"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { validateRestDays } from "@/lib/settings-validation";

export interface UserSettingsUpdate {
  restDays: number[];
  verdictDropDow: number;
  verdictDropTime: string;
  quietHoursStart: string;
  quietHoursEnd: string;
  notificationsEnabled: boolean;
}

export async function updateUserSettings(
  update: UserSettingsUpdate,
): Promise<{ ok: boolean; error?: string }> {
  const restDaysCheck = validateRestDays(update.restDays);
  if (!restDaysCheck.ok) return { ok: false, error: restDaysCheck.error };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Not signed in." };

  const { error } = await supabase
    .from("user_settings")
    .update({
      rest_days: update.restDays,
      verdict_drop_dow: update.verdictDropDow,
      verdict_drop_time: update.verdictDropTime,
      quiet_hours_start: update.quietHoursStart,
      quiet_hours_end: update.quietHoursEnd,
      notifications_enabled: update.notificationsEnabled,
    })
    .eq("user_id", user.id);

  if (error) return { ok: false, error: error.message };

  revalidatePath("/settings");
  return { ok: true };
}

export async function updateTimezone(timezone: string): Promise<void> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;

  await supabase.from("users").update({ timezone }).eq("id", user.id);
}
```

- [ ] **Step 2: Settings page (server component)**

`apps/web/src/app/settings/page.tsx`:

```tsx
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { SettingsForm } from "@/components/settings-form";
import { SyncTimezone } from "@/components/sync-timezone";

export default async function SettingsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: settings } = await supabase
    .from("user_settings")
    .select("*")
    .eq("user_id", user.id)
    .single();

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col gap-6 px-5 py-10">
      <h1 className="text-2xl font-semibold text-ink">Settings</h1>
      <SyncTimezone />
      <SettingsForm initial={settings} />
    </main>
  );
}
```

- [ ] **Step 3: Settings form (client component)**

`apps/web/src/components/settings-form.tsx`:

```tsx
"use client";

import { useState } from "react";
import { updateUserSettings } from "@/lib/actions/settings";

interface SettingsFormProps {
  initial: {
    rest_days: number[];
    verdict_drop_dow: number;
    verdict_drop_time: string;
    quiet_hours_start: string;
    quiet_hours_end: string;
    notifications_enabled: boolean;
  };
}

const WEEKDAYS = [
  { value: 1, label: "Mon" },
  { value: 2, label: "Tue" },
  { value: 3, label: "Wed" },
  { value: 4, label: "Thu" },
  { value: 5, label: "Fri" },
  { value: 6, label: "Sat" },
  { value: 7, label: "Sun" },
];

export function SettingsForm({ initial }: SettingsFormProps) {
  const [restDays, setRestDays] = useState<number[]>(initial.rest_days);
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [error, setError] = useState<string | null>(null);

  function toggleDay(day: number) {
    setRestDays((prev) => {
      if (prev.includes(day)) return prev.filter((d) => d !== day);
      if (prev.length >= 2) return prev; // client-side cap; server re-validates
      return [...prev, day];
    });
  }

  async function handleSave() {
    setStatus("saving");
    const result = await updateUserSettings({
      restDays,
      verdictDropDow: initial.verdict_drop_dow,
      verdictDropTime: initial.verdict_drop_time,
      quietHoursStart: initial.quiet_hours_start,
      quietHoursEnd: initial.quiet_hours_end,
      notificationsEnabled: initial.notifications_enabled,
    });
    if (result.ok) {
      setStatus("saved");
    } else {
      setStatus("error");
      setError(result.error ?? "Could not save settings.");
    }
  }

  return (
    <div className="glass flex flex-col gap-4 rounded-2xl p-5">
      <div>
        <div className="mb-2 text-sm text-ink-muted">
          Operating Schedule — up to 2 rest days that never break the Ring
        </div>
        <div className="flex gap-2">
          {WEEKDAYS.map((d) => {
            const active = restDays.includes(d.value);
            return (
              <button
                key={d.value}
                type="button"
                onClick={() => toggleDay(d.value)}
                className={`rounded-full px-3 py-1.5 text-xs ${
                  active ? "gradient-accent text-bg" : "glass text-ink-muted"
                }`}
              >
                {d.label}
              </button>
            );
          })}
        </div>
      </div>

      <button
        type="button"
        onClick={handleSave}
        disabled={status === "saving"}
        className="gradient-accent rounded-xl py-2.5 text-sm font-medium text-bg"
      >
        {status === "saving" ? "Saving…" : "Save settings"}
      </button>
      {status === "saved" && <p className="text-sm text-rating-up">Saved.</p>}
      {status === "error" && <p className="text-sm text-rating-down">{error}</p>}
    </div>
  );
}
```

- [ ] **Step 4: Timezone sync (client component)**

`apps/web/src/components/sync-timezone.tsx`:

```tsx
"use client";

import { useEffect } from "react";
import { updateTimezone } from "@/lib/actions/settings";

export function SyncTimezone() {
  useEffect(() => {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    void updateTimezone(tz);
  }, []);

  return null;
}
```

- [ ] **Step 5: Verify it builds**

Run: `pnpm --filter @proof-os/web build`
Expected: builds clean; `/settings` appears in the route list.

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/lib/actions apps/web/src/app/settings apps/web/src/components/settings-form.tsx apps/web/src/components/sync-timezone.tsx
git commit -m "feat(web): settings page with Operating Schedule + timezone sync"
```

---

### Task 7: `SupabaseAuthGuard` + protected `/users/me` (api)

**Files:**
- Modify: `apps/api/src/app.module.ts`
- Create: `apps/api/src/modules/auth/supabase-auth.guard.ts`
- Test: `apps/api/src/modules/auth/supabase-auth.guard.spec.ts`
- Create: `apps/api/src/modules/auth/current-user.decorator.ts`
- Create: `apps/api/src/modules/users/users.controller.ts`
- Test: `apps/api/test/users.e2e-spec.ts`

- [ ] **Step 1: Write the failing guard test**

`apps/api/src/modules/auth/supabase-auth.guard.spec.ts`:

```ts
import * as jwt from 'jsonwebtoken';
import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { SupabaseAuthGuard } from './supabase-auth.guard';

const SECRET = 'test-secret-at-least-32-characters-long';

function contextWithHeader(authorization?: string): ExecutionContext {
  return {
    switchToHttp: () => ({
      getRequest: () => ({ headers: { authorization } }),
    }),
  } as unknown as ExecutionContext;
}

describe('SupabaseAuthGuard', () => {
  const originalSecret = process.env.SUPABASE_JWT_SECRET;

  beforeEach(() => {
    process.env.SUPABASE_JWT_SECRET = SECRET;
  });

  afterEach(() => {
    process.env.SUPABASE_JWT_SECRET = originalSecret;
  });

  it('accepts a validly signed token and attaches the user', () => {
    const token = jwt.sign({ sub: 'user-123', email: 'a@example.com', role: 'authenticated' }, SECRET);
    const ctx = contextWithHeader(`Bearer ${token}`);
    const guard = new SupabaseAuthGuard();

    expect(guard.canActivate(ctx)).toBe(true);
    const request = ctx.switchToHttp().getRequest();
    expect(request.user).toEqual({ id: 'user-123', email: 'a@example.com', role: 'authenticated' });
  });

  it('rejects a missing authorization header', () => {
    const ctx = contextWithHeader(undefined);
    const guard = new SupabaseAuthGuard();
    expect(() => guard.canActivate(ctx)).toThrow(UnauthorizedException);
  });

  it('rejects a token signed with the wrong secret', () => {
    const token = jwt.sign({ sub: 'user-123' }, 'wrong-secret-at-least-32-characters');
    const ctx = contextWithHeader(`Bearer ${token}`);
    const guard = new SupabaseAuthGuard();
    expect(() => guard.canActivate(ctx)).toThrow(UnauthorizedException);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @proof-os/api test -- supabase-auth.guard`
Expected: FAIL — `./supabase-auth.guard` not found.

- [ ] **Step 3: Implement the guard**

`apps/api/src/modules/auth/supabase-auth.guard.ts`:

```ts
import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import * as jwt from 'jsonwebtoken';

export interface AuthenticatedUser {
  id: string;
  email?: string;
  role: string;
}

@Injectable()
export class SupabaseAuthGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    const authHeader: string | undefined = request.headers['authorization'];

    if (!authHeader?.startsWith('Bearer ')) {
      throw new UnauthorizedException('Missing bearer token');
    }

    const token = authHeader.slice('Bearer '.length);
    const secret = process.env.SUPABASE_JWT_SECRET;
    if (!secret) {
      throw new Error('SUPABASE_JWT_SECRET is not configured');
    }

    try {
      const payload = jwt.verify(token, secret) as jwt.JwtPayload;
      const user: AuthenticatedUser = {
        id: payload.sub as string,
        email: payload.email as string | undefined,
        role: (payload.role as string) ?? 'authenticated',
      };
      request.user = user;
      return true;
    } catch {
      throw new UnauthorizedException('Invalid or expired token');
    }
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @proof-os/api test -- supabase-auth.guard`
Expected: PASS, 3 tests.

- [ ] **Step 5: `CurrentUser` decorator**

`apps/api/src/modules/auth/current-user.decorator.ts`:

```ts
import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { AuthenticatedUser } from './supabase-auth.guard';

export const CurrentUser = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): AuthenticatedUser => {
    const request = ctx.switchToHttp().getRequest();
    return request.user;
  },
);
```

- [ ] **Step 6: `/users/me` controller**

`apps/api/src/modules/users/users.controller.ts`:

```ts
import { Controller, Get, UseGuards } from '@nestjs/common';
import { SupabaseAuthGuard } from '../auth/supabase-auth.guard';
import type { AuthenticatedUser } from '../auth/supabase-auth.guard'; // must be `import type` -- a value import of an interface used only in a decorated method signature fails `tsc` (not caught by ts-jest) under this project's isolatedModules + emitDecoratorMetadata
import { CurrentUser } from '../auth/current-user.decorator';

@Controller('users')
export class UsersController {
  @Get('me')
  @UseGuards(SupabaseAuthGuard)
  me(@CurrentUser() user: AuthenticatedUser): AuthenticatedUser {
    return user;
  }
}
```

- [ ] **Step 7: Wire `ConfigModule` and the new controller into `AppModule`**

`apps/api/src/app.module.ts`:

```ts
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { HealthController } from './modules/health/health.controller';
import { UsersController } from './modules/users/users.controller';

@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true })],
  controllers: [AppController, HealthController, UsersController],
  providers: [AppService],
})
export class AppModule {}
```

- [ ] **Step 8: Write the e2e test proving it end-to-end**

`apps/api/test/users.e2e-spec.ts`:

```ts
import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest'; // default import -- `import * as request` fails at runtime with "request is not a function"
import * as jwt from 'jsonwebtoken';
import { AppModule } from '../src/app.module';

describe('UsersController (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('rejects requests with no token', () => {
    return request(app.getHttpServer()).get('/users/me').expect(401);
  });

  it('returns the authenticated user for a valid Supabase-shaped token', () => {
    const token = jwt.sign(
      { sub: 'e2e-user-id', email: 'e2e@example.com', role: 'authenticated' },
      process.env.SUPABASE_JWT_SECRET!,
    );

    return request(app.getHttpServer())
      .get('/users/me')
      .set('Authorization', `Bearer ${token}`)
      .expect(200)
      .expect({ id: 'e2e-user-id', email: 'e2e@example.com', role: 'authenticated' });
  });
});
```

- [ ] **Step 9: Run all api tests**

Run: `pnpm --filter @proof-os/api test && pnpm --filter @proof-os/api test:e2e`
Expected: unit tests PASS (health + app + guard, 6 total); e2e PASS (3 total: original app e2e + 2 users e2e).

- [ ] **Step 10: Commit**

```bash
git add apps/api/src/app.module.ts apps/api/src/modules/auth apps/api/src/modules/users apps/api/test/users.e2e-spec.ts
git commit -m "feat(api): SupabaseAuthGuard + protected GET /users/me"
```

---

### Task 8: Automated magic-link round-trip test

Proves "login round-trip works locally" without a browser: drives the real local Supabase Auth + Mailpit (the local dev stack's email catcher) end to end.

**Two real bugs were found by testing this against the live local instance before trusting the design below — fix them first:**

1. **`supabase/config.toml`'s `[auth].additional_redirect_urls` doesn't include our callback URL.** Supabase silently falls back to `site_url` (dropping the requested path entirely) for any `emailRedirectTo` not on this allowlist — confirmed by sending a real OTP email and reading the actual link Supabase generated, which redirected to bare `http://127.0.0.1:3000` instead of `/auth/callback`. Add the callback URL:

```toml
# in [auth], replace the existing additional_redirect_urls line:
additional_redirect_urls = [
  "https://127.0.0.1:3000",
  "http://localhost:3000/auth/callback",
  "http://127.0.0.1:3000/auth/callback",
]
```

Apply with `supabase stop && supabase start` (a config-only change; no new migration needed).

2. **The Supabase JS client defaults to the *implicit* flow, not PKCE.** A plain `createClient(url, key)` produces a magic-link email whose token is NOT prefixed `pkce_`, and following it redirects with `#access_token=...` as a URL **fragment** — no `code` query param at all, so `exchangeCodeForSession` has nothing to consume. Confirmed by fetching the real verify link with `redirect: "manual"` and reading the `Location` header both ways. The real app is fine (`@supabase/ssr`'s `createBrowserClient` defaults to PKCE internally), but this test must **explicitly** request it too — `createClient(url, key, { auth: { flowType: "pkce" } })` — to accurately exercise what the app does, and to get a `?code=` param to extract at all.

**Files:**
- Modify: `supabase/config.toml`
- Modify: `apps/web/vitest.config.ts` (load `.env.local` — Vitest doesn't do this automatically the way Next.js does)
- Test: `apps/web/test/integration/magic-link.test.ts`

- [ ] **Step 0: Fix the redirect allowlist and restart Supabase**

Apply the `additional_redirect_urls` change above, then:

```bash
supabase stop
supabase start
```

- [ ] **Step 1: Get the Mailpit URL**

From `supabase status -o json`, note `MAILPIT_URL` (`http://127.0.0.1:54334`).

- [ ] **Step 1b: Make Vitest load `.env.local`**

`pnpm --filter @proof-os/web add -D dotenv`, then in `apps/web/vitest.config.ts`:

```ts
import { defineConfig } from "vitest/config";
import { config } from "dotenv";

// Next.js loads .env.local for the app automatically; Vitest doesn't, so
// integration tests that need NEXT_PUBLIC_SUPABASE_* would otherwise run
// against undefined env vars.
config({ path: ".env.local" });

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    environment: "node",
  },
});
```

- [ ] **Step 2: Write the test**

`apps/web/test/integration/magic-link.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://127.0.0.1:54331";
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const MAILPIT_URL = "http://127.0.0.1:54334";
const REDIRECT_TO = "http://localhost:3000/auth/callback";

interface MailpitMessage {
  ID: string;
  To: { Address: string }[];
}

async function waitForEmail(to: string, timeoutMs = 8000): Promise<string> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const res = await fetch(`${MAILPIT_URL}/api/v1/messages?limit=25`);
    const body = (await res.json()) as { messages: MailpitMessage[] };
    const match = body.messages.find((m) => m.To.some((t) => t.Address === to));
    if (match) {
      const detail = await fetch(`${MAILPIT_URL}/api/v1/message/${match.ID}`);
      const detailBody = (await detail.json()) as { Text: string };
      return detailBody.Text;
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`No email arrived for ${to} within ${timeoutMs}ms`);
}

function extractVerifyLink(emailText: string): string {
  const match = emailText.match(/http:\/\/127\.0\.0\.1:54331\/auth\/v1\/verify\?[^\s"'<>]+/);
  if (!match) throw new Error(`No verify link found in email:\n${emailText}`);
  return match[0];
}

describe("magic-link auth round trip (real local Supabase)", () => {
  it("delivers a working session end to end", async () => {
    const email = `m1-test-${Date.now()}@example.com`;

    // flowType: "pkce" is required here to match what the real app's
    // browser client (@supabase/ssr's createBrowserClient, which defaults
    // to PKCE) actually does. Without it, Supabase issues an *implicit*
    // flow link instead (#access_token=... fragment, no `code` param at
    // all) and this test's code-extraction step would fail.
    const supabase = createClient(SUPABASE_URL, ANON_KEY, {
      auth: { flowType: "pkce" },
    });

    const { error: otpError } = await supabase.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: REDIRECT_TO },
    });
    expect(otpError).toBeNull();

    const emailText = await waitForEmail(email);
    const verifyLink = extractVerifyLink(emailText);

    const verifyResponse = await fetch(verifyLink, { redirect: "manual" });
    expect(verifyResponse.status).toBeGreaterThanOrEqual(300);
    expect(verifyResponse.status).toBeLessThan(400);

    const location = verifyResponse.headers.get("location")!;
    expect(location.startsWith(REDIRECT_TO)).toBe(true);

    const code = new URL(location).searchParams.get("code");
    expect(code).toBeTruthy();

    const { data, error: exchangeError } = await supabase.auth.exchangeCodeForSession(code!);
    expect(exchangeError).toBeNull();
    expect(data.session?.user.email).toBe(email);
  }, 15000);
});
```

- [ ] **Step 3: Run it**

Run: `pnpm --filter @proof-os/web test -- magic-link`
Expected: PASS (1 test). If it fails with "No email arrived," confirm `supabase status` shows the stack running and `MAILPIT_URL` matches.

- [ ] **Step 4: Commit**

```bash
git add supabase/config.toml apps/web/vitest.config.ts apps/web/package.json apps/web/test/integration/magic-link.test.ts
git commit -m "test(web): automated magic-link round-trip against local Supabase + Mailpit"
```

---

### Task 9: RLS proof tests

Covers the 4 RLS shapes in `proof-os-schema.sql` (file header, convention 2) with one representative table each, using two real throwaway Supabase Auth users created via the admin API. Tables sharing an already-proven shape (e.g. `checklist_run_items` shares `checklist_items`'s parent-EXISTS pattern) are not re-tested individually — see the comment at the top of the test file for the full mapping.

**A significant bug was found here, in the schema itself, not the test.** The first run of every test in this task failed with `permission denied for table habits` (and similar). Diagnosis against the live instance (`\dp habits`, then `select * from pg_default_acl`) showed current Supabase default-ACL policy restricts `anon`, `authenticated`, **and `service_role`** to TRUNCATE/REFERENCES/TRIGGER/MAINTAIN only on any table created by the `postgres` role — no SELECT/INSERT/UPDATE/DELETE. This is the "new cloud default" `auto_expose_new_tables` comment in `supabase/config.toml`'s `[api]` section refers to. **RLS policies alone do not grant table access** — Postgres requires an explicit `GRANT` before a policy is ever evaluated. `0001_init.sql` created RLS policies for every table but never granted the underlying table privileges (except `ai_provider_configs`, which already had a deliberate column-restricted grant). Fixed with a new migration:

**Files:**
- Create: `supabase/migrations/0003_grant_data_api_privileges.sql`
- Modify: `proof-os-schema.sql` (append the same grants, in the same two spots — after the RLS section for tables, after the VIEWS section for views, since `GRANT` needs the target to already exist, unlike the earlier trigger function)
- Modify: `apps/api/test/jest-e2e.json` (add `"setupFiles": ["dotenv/config"]` — this test doesn't boot the Nest app, so `@nestjs/config`'s dotenv loading never triggers, and `SUPABASE_SERVICE_ROLE_KEY` would read as undefined)
- Test: `apps/api/test/rls/rls.e2e-spec.ts`

- [ ] **Step 0: Fix the grants**

`supabase/migrations/0003_grant_data_api_privileges.sql`:

```sql
-- Owner-CRUD tables: full CRUD to authenticated (RLS FOR ALL policies
-- restrict every action to the owning row).
GRANT SELECT, INSERT, UPDATE, DELETE ON
  users, user_settings,
  checklists, checklist_items, checklist_runs, checklist_run_items,
  habits, habit_logs,
  metric_definitions, metric_entries,
  decision_entries, decision_reviews,
  weekly_reviews
TO authenticated;

-- Global, read-only checklist template library.
GRANT SELECT ON checklist_templates, checklist_template_items TO authenticated;

-- Owner-READ system-computed tables: authenticated gets SELECT only
-- (also enforced at the RLS layer); service_role is the sole writer.
GRANT SELECT ON
  rating_state, rating_history,
  user_streaks, streak_freezes,
  ai_review_sessions, week_cards, ai_insights, receipts, notification_outbox
TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON
  rating_state, rating_history,
  user_streaks, streak_freezes,
  ai_review_sessions, week_cards, ai_insights, receipts, notification_outbox
TO service_role;

-- ai_provider_configs already has a column-restricted SELECT grant for
-- authenticated (encrypted_key must never be client-readable). service_role
-- is the sole writer.
GRANT SELECT, INSERT, UPDATE, DELETE ON ai_provider_configs TO service_role;

-- Views: same restriction applies to views as tables.
GRANT SELECT ON docket, decision_calibration, habit_completion_7d, rating_current
TO authenticated;
```

Apply with `supabase db reset`, then add `"setupFiles": ["dotenv/config"]` to `apps/api/test/jest-e2e.json` (install `dotenv` as a devDependency of `apps/api` first: `pnpm --filter @proof-os/api add -D dotenv`).

- [ ] **Step 1: Write the test**

`apps/api/test/rls/rls.e2e-spec.ts`:

```ts
import { createClient, SupabaseClient } from '@supabase/supabase-js';

/**
 * RLS shape coverage (see proof-os-schema.sql file header, convention 2):
 *   - owner-CRUD, direct user_id column      -> proven via `habits`
 *     (users, user_settings, checklists, metric_definitions, decision_entries,
 *      weekly_reviews share this identical policy shape)
 *   - owner-CRUD, via parent EXISTS          -> proven via `checklist_items`
 *     (checklist_run_items shares this identical policy shape)
 *   - owner-CRUD, denormalized user_id + composite FK -> proven via `habit_logs`
 *     (decision_reviews shares this identical policy shape)
 *   - owner-READ only, service-role writes   -> proven via `rating_state`
 *     (rating_history, user_streaks, streak_freezes, ai_review_sessions,
 *      week_cards, ai_insights, receipts, notification_outbox,
 *      ai_provider_configs share this identical policy shape)
 */

const SUPABASE_URL = process.env.SUPABASE_URL ?? 'http://127.0.0.1:54331';
const ANON_KEY = process.env.SUPABASE_ANON_KEY!;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!;

async function createTestUser(admin: SupabaseClient, email: string): Promise<string> {
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: 'test-password-123!',
    email_confirm: true,
  });
  if (error) throw error;
  return data.user!.id;
}

async function clientAs(email: string): Promise<SupabaseClient> {
  const client = createClient(SUPABASE_URL, ANON_KEY);
  const { error } = await client.auth.signInWithPassword({ email, password: 'test-password-123!' });
  if (error) throw error;
  return client;
}

describe('RLS proof (e2e, live local Supabase)', () => {
  const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);
  let userAId: string;
  let userBId: string;
  let clientA: SupabaseClient;
  let clientB: SupabaseClient;

  beforeAll(async () => {
    const suffix = Date.now();
    userAId = await createTestUser(admin, `rls-a-${suffix}@example.com`);
    userBId = await createTestUser(admin, `rls-b-${suffix}@example.com`);
    clientA = await clientAs(`rls-a-${suffix}@example.com`);
    clientB = await clientAs(`rls-b-${suffix}@example.com`);
  }, 20000);

  afterAll(async () => {
    await admin.auth.admin.deleteUser(userAId);
    await admin.auth.admin.deleteUser(userBId);
  });

  it('owner-CRUD direct: user B cannot see user A row in `habits`', async () => {
    const { data: created, error: insertError } = await clientA
      .from('habits')
      .insert({ user_id: userAId, name: 'A-only habit' })
      .select()
      .single();
    expect(insertError).toBeNull();

    const { data: seenByB } = await clientB.from('habits').select('*').eq('id', created!.id);
    expect(seenByB).toEqual([]);

    const { data: seenByA } = await clientA.from('habits').select('*').eq('id', created!.id);
    expect(seenByA).toHaveLength(1);
  });

  it('owner-CRUD via parent EXISTS: user B cannot see user A row in `checklist_items`', async () => {
    const { data: checklist } = await clientA
      .from('checklists')
      .insert({ user_id: userAId, name: 'A checklist', checklist_type: 'do_confirm' })
      .select()
      .single();

    const { data: item } = await clientA
      .from('checklist_items')
      .insert({ checklist_id: checklist!.id, position: 1, content: 'step one' })
      .select()
      .single();

    const { data: seenByB } = await clientB.from('checklist_items').select('*').eq('id', item!.id);
    expect(seenByB).toEqual([]);
  });

  it('owner-CRUD denormalized user_id: user B cannot see user A row in `habit_logs`', async () => {
    const { data: habit } = await clientA
      .from('habits')
      .insert({ user_id: userAId, name: 'Another A habit' })
      .select()
      .single();

    const { data: log } = await clientA
      .from('habit_logs')
      .insert({ habit_id: habit!.id, user_id: userAId, log_date: '2026-07-05' })
      .select()
      .single();

    const { data: seenByB } = await clientB.from('habit_logs').select('*').eq('id', log!.id);
    expect(seenByB).toEqual([]);
  });

  it('owner-READ only: user B cannot see the service-role-written `rating_state` row for user A', async () => {
    await admin.from('rating_state').insert({ user_id: userAId, rating: 1250, graded_count: 3 });

    const { data: seenByB } = await clientB.from('rating_state').select('*').eq('user_id', userAId);
    expect(seenByB).toEqual([]);

    const { data: seenByA } = await clientA.from('rating_state').select('*').eq('user_id', userAId);
    expect(seenByA).toHaveLength(1);

    // Confirm the client (non-service-role) genuinely cannot write here either.
    const { error: writeError } = await clientA
      .from('rating_state')
      .update({ rating: 9999 })
      .eq('user_id', userAId);
    expect(writeError).not.toBeNull();
  });
});
```

- [ ] **Step 2: Run it**

Run: `pnpm --filter @proof-os/api test:e2e -- rls`
Expected: PASS, 4 tests. If `createUser` fails, confirm `SUPABASE_SERVICE_ROLE_KEY` in `apps/api/.env` is correct.

- [ ] **Step 3: Commit**

```bash
git add apps/api/test/rls
git commit -m "test(api): RLS proof tests across all 4 policy shapes in the schema"
```

---

### Task 10: Manual end-to-end check + plan wrap-up

- [ ] **Step 1: Run every automated check once, in order**

```bash
pnpm --filter @proof-os/shared test
pnpm --filter @proof-os/api test
pnpm --filter @proof-os/api test:e2e
pnpm --filter @proof-os/web test
pnpm -r build
```

Expected: everything green.

- [ ] **Step 2: Drive the real running app over HTTP, then do the one thing that genuinely needs a browser**

No browser tool is available in this environment (confirmed again this milestone). What was verified by scripting against the real running app (`pnpm --filter @proof-os/web dev` on port 3000 — must be 3000 or a port added to `additional_redirect_urls`, see Task 8's Step 0 fix):

- `GET /` → 200, `GET /login` → 200, `GET /settings` unauthenticated → 307 to `/login` (the proxy's route protection works).
- A real magic-link email → Supabase's verify link → the app's own `/auth/callback?code=...` route correctly receives the request (confirmed the redirect path survives once the port matches the allowlist).

**What could not be verified this way, and why:** completing the PKCE exchange inside `/auth/callback` requires the `code_verifier` that `signInWithOtp` generated to be retrievable — in the real app, `@supabase/ssr`'s browser client stores it in a cookie, which the browser then sends along when it navigates to the callback URL, and the server client reads it from that cookie. A script driving `signInWithOtp` from a separate plain `@supabase/supabase-js` client (no `@supabase/ssr`, no real browser navigation) has no way to produce or transmit that cookie, so the callback's `exchangeCodeForSession` fails with a code-verifier mismatch — confirmed by trying it and getting redirected back to `/login?error=auth`. This is `@supabase/ssr`'s own internal, well-established mechanism (the reason the package exists), not custom code in this app; the app's own code (client/server helpers, the callback route) matches Supabase's documented pattern exactly. Closing this specific gap needs a real browser or a browser-automation tool (Playwright/Puppeteer) — neither is available here.

**Do this by hand once, in a real browser, before considering M1 done:** open `http://localhost:3000/login`, submit your own email, open Mailpit at `http://127.0.0.1:54334`, click the link in the received email, confirm you land on `/settings` signed in, toggle a rest day, save, refresh the page, confirm it persisted.

- [ ] **Step 3: Update the master plan tracker**

In `docs/superpowers/plans/2026-07-05-proof-os-mlp.md`, check off the M1 tracker line and both M1 brief steps ("author the detailed plan" and "execute it"), and update `CLAUDE.md`'s Current Status section to describe M1 as complete.

- [ ] **Step 4: Commit**

```bash
git add docs/superpowers/plans/2026-07-05-proof-os-mlp.md CLAUDE.md
git commit -m "docs: mark Milestone 1 complete"
```

---

## Self-Review Notes (author)

- **Spec coverage:** magic-link auth (Tasks 3-4, 8) · API JWT guard (Task 7) · users row auto-created, timezone from browser (Task 2, Task 6 Step 4) · user_settings CRUD (Task 6) · RLS proof across every policy shape (Task 9) · login round-trip + settings screen acceptance criteria (Task 10). All brief items covered.
- **Placeholder scan:** no TBD/TODO; every step has complete, runnable code.
- **Type consistency:** `AuthenticatedUser` shape (`id`, `email`, `role`) is identical across the guard (Task 7 Step 3), the decorator (Step 5), the controller (Step 6), and the e2e assertion (Step 8) — checked. `UserSettingsUpdate` fields in the server action (Task 6 Step 1) match the props consumed by `SettingsForm` (Task 6 Step 3) and the columns in `proof-os-schema.sql`'s `user_settings` table — checked.
