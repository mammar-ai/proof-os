# Proof OS — Demo Walkthrough Script

**Format:** ~3-minute screen recording, you narrating (first person, founder voice).
**Tone:** calm and direct — no hype, no exclamation marks. Let the mechanic be the wow. That *is* the brand.
**Assumes:** signed in at `localhost:3000` with your Gemini key connected.

---

## Before you hit record (≈2-min prep, so no screen is empty)

1. **Sign in** — magic link lands in Mailpit at `localhost:54334` (not 54324).
2. **Run onboarding once** if your account is fresh — it creates your *seed decision* and gives the Docket/Judgment something real to show. (Skip if you already have data.)
3. **On Today, close the Ring** — check one checklist item or log one habit, so the streak reads as a real act, not zero.
4. **Have one decision ready to grade** in the Docket (a sealed decision that's due). If you don't have one, capture one at `/decisions/new` during onboarding and set its review date to today.
5. **Open these in order** so you can click straight through: Today → New Decision → Docket → Judgment → Receipts → Settings.

---

## THE SCRIPT

### [0:00–0:18] — Hook  · screen: landing page → Today
> "Every self-improvement app rewards you for showing up — streaks for opening it, badges for reading a page. Proof OS rewards exactly one thing: evidence. That's the whole thesis — evidence over affirmations. Here's what that actually looks like."

*(Action: sign in, land on Today.)*

### [0:18–0:42] — The Ring and the daily loop  · screen: Today
> "This is Today. The Ring only closes when I do something real — finish a checklist, log a habit, hit a metric. Opening the app counts for nothing, on purpose. So this streak isn't attendance. It's a record of acts I actually completed."

*(Action: check a checklist item — the Ring updates. Tap through the bottom nav to show it's a full product, not one screen.)*

### [0:42–1:20] — Capture and seal a decision  · screen: /decisions/new
> "Now the core. I log a decision before I know how it turns out — and I lock in how confident I am. Say I'm shipping a feature Friday and I'm 70% sure it lands clean. When I seal it, that confidence and my expected outcome become immutable — the app can't change them, and neither can I. There's a database trigger enforcing it. We call that Product Law four."

*(Action: set the confidence slider, seal the decision.)*

### [1:20–2:05] — Blind grading and calibration  · screen: /docket → grade
> "Days later it comes due in the Docket. Here's the part no other app does: when I grade how it actually went, my original confidence is blurred out. I judge the outcome blind, so I can't quietly flatter my past self. Then it reveals — I said 70%, and here's what really happened. Do that enough times and you get a calibration record: are you actually as good a judge as you think you are?"

*(Action: grade the outcome, then hit reveal — show the blur lifting and the calibration result.)*

### [2:05–2:32] — Judgment Rating  · screen: /judgment
> "All of that rolls up into your Judgment Rating — a Brier-scored Elo. It starts at Calibrating and climbs through Sound, Sharp, Shrewd, up to Oracle. It's never social, you can never buy it, and grading yourself harshly never costs you a thing. It moves only on how well-calibrated your called shots were."

### [2:32–3:00] — Receipts, BYOK, the Constitution  · screens: /receipts → /settings
> "Every reward in here is a receipt — tied to real evidence, never a hollow 'great job.' The AI runs on your own key: your provider, your data. And the whole product is governed by an Integrity Constitution the code literally can't violate — money can't buy a streak, self-reports can't buy a rating. Evidence over affirmations, all the way down."

*(Close on the Today screen or the logo.)*

---

## 90-second cut (if the submission is short)

Hook → **Capture & seal** → **Blind grading + reveal** → one line on Judgment Rating → "every reward is a receipt" close. Drop the Ring detail and the Receipts/Settings tour. The seal-then-grade-blind arc is the whole story; protect that.

## Optional add-ons (if you need ~5 min)

- **Onboarding / Verdict Zero:** the seed decision — you commit a confidence before the app shows you anything.
- **Week Cards** (`/cards`): the weekly review composes an ink-on-paper card you can export as an image — and your Rating is deliberately never printed on it.
- **Settings → AI provider:** live model selection, connect/verify a key on the spot.

## Honest caveats (only if asked — don't volunteer, but don't get caught out)

- The **Voice agent** is labeled *preview · simulated* on purpose — real-time Gemini Live audio is the next milestone, not faked.
- Running **locally**; deployment config (Render + Vercel + hosted Supabase) is written and documented, just not pushed live yet.
