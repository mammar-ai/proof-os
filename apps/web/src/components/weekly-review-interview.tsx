"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  startWeeklyReviewInterview,
  sendWeeklyReviewTurn,
  completeWeeklyReviewInterview,
  saveWeeklyReview,
  type WeeklyReviewDraft,
} from "@/lib/actions/weekly-review";

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export function WeeklyReviewInterview({ hasProviderConfig }: { hasProviderConfig: boolean }) {
  const router = useRouter();
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [draft, setDraft] = useState<WeeklyReviewDraft | null>(null);
  const [status, setStatus] = useState<"idle" | "starting" | "sending" | "done">("idle");
  const [error, setError] = useState<string | null>(null);

  async function handleStart() {
    setStatus("starting");
    const result = await startWeeklyReviewInterview();
    setStatus("idle");
    if (!result.sessionId) {
      setError(result.error ?? "Could not start.");
      return;
    }
    setSessionId(result.sessionId);
    setMessages([{ role: "assistant", content: "Let's talk through your week. What's the first thing that comes to mind?" }]);
  }

  async function handleSend() {
    if (!sessionId || !input.trim()) return;
    const userMessage = input;
    setInput("");
    setMessages((prev) => [...prev, { role: "user", content: userMessage }]);
    setStatus("sending");
    const result = await sendWeeklyReviewTurn(sessionId, userMessage);
    setStatus("idle");
    if (result.error) {
      setError(result.error);
      return;
    }
    setMessages((prev) => [...prev, { role: "assistant", content: result.reply ?? "" }]);
    if (result.done) {
      const outcome = await completeWeeklyReviewInterview(sessionId);
      if (outcome.ok && outcome.draft) {
        setDraft(outcome.draft);
        setStatus("done");
      } else {
        setError(outcome.error ?? "Could not complete the review.");
      }
    }
  }

  async function handleSave() {
    if (!draft) return;
    const result = await saveWeeklyReview({
      sessionId,
      wins: draft.wins,
      promisesKept: draft.promises_kept,
      promisesBroken: draft.promises_broken,
      top3NextWeek: draft.top_3_next_week,
      sayingNoTo: draft.saying_no_to ?? "",
      drainedBy: draft.drained_by ?? "",
      energizedBy: draft.energized_by ?? "",
      identitySentence: draft.identity_sentence,
      identityCitations: draft.identity_citations,
    });
    if (result.ok) router.push("/");
    else setError(result.error ?? "Could not save.");
  }

  if (!hasProviderConfig) {
    return (
      <p className="text-sm text-ink-muted">
        Connect an AI provider in Settings to run this as an interview, or use the manual review form.
      </p>
    );
  }

  if (draft) {
    return (
      <div className="flex flex-col gap-4">
        <h2 className="text-lg font-semibold text-ink">Your draft</h2>
        <div className="glass rounded-2xl p-4 text-sm text-ink-muted">
          <div className="font-medium text-ink">Wins</div>
          <ul className="list-disc pl-5">{draft.wins.map((w) => <li key={w}>{w}</li>)}</ul>
        </div>
        {draft.identity_sentence && (
          <div className="glass rounded-2xl p-4 text-sm text-ink">&quot;{draft.identity_sentence}&quot;</div>
        )}
        <button onClick={handleSave} className="gradient-accent rounded-xl py-3 text-sm font-medium text-bg">
          Save this review
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {sessionId === null ? (
        <button onClick={handleStart} disabled={status === "starting"} className="gradient-accent rounded-xl py-3 text-sm font-medium text-bg">
          {status === "starting" ? "Starting…" : "Start weekly review"}
        </button>
      ) : (
        <>
          <div className="flex flex-col gap-2">
            {messages.map((m, i) => (
              <div key={i} className={`glass rounded-2xl p-3 text-sm ${m.role === "user" ? "text-ink" : "text-ink-muted"}`}>
                {m.content}
              </div>
            ))}
          </div>
          <div className="flex gap-2">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleSend()}
              className="glass flex-1 rounded-xl px-4 py-2 text-sm text-ink outline-none"
            />
            <button onClick={handleSend} disabled={status === "sending"} className="gradient-accent rounded-xl px-4 py-2 text-sm font-medium text-bg">
              Send
            </button>
          </div>
        </>
      )}
      {error && <p className="text-sm text-rating-down">{error}</p>}
    </div>
  );
}
