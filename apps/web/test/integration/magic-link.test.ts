import { describe, it, expect } from "vitest";
import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://127.0.0.1:54331";
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const MAILPIT_URL = "http://127.0.0.1:54334";
const REDIRECT_TO = "http://localhost:3000/auth/callback";

// This is a LIVE integration test: it needs the local Supabase stack actually
// running (Auth on :54331, Mailpit on :54334) plus the anon key from .env.local.
// In CI — and anywhere that infra/env is absent — it skips cleanly instead of
// crashing, mirroring the adapter live-verification specs' maybeDescribe pattern.
const maybeDescribe = ANON_KEY ? describe : describe.skip;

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

maybeDescribe("magic-link auth round trip (real local Supabase)", () => {
  it("delivers a working session end to end", async () => {
    const email = `m1-test-${Date.now()}@example.com`;

    // flowType: "pkce" is required here to match what the real app's
    // browser client (@supabase/ssr's createBrowserClient, which defaults
    // to PKCE) actually does. Without it, Supabase issues an *implicit*
    // flow link instead (#access_token=... fragment, no `code` param at
    // all) and this test's code-extraction step would fail — confirmed by
    // hand against the live local instance before writing this test.
    const supabase = createClient(SUPABASE_URL, ANON_KEY!, {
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
