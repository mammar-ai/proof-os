"use client";

import { useState } from "react";
import { motion } from "motion/react";
import { acknowledgeReceipt, type ReceiptView } from "@/lib/actions/receipts";

export function ReceiptMoment({ receipts }: { receipts: ReceiptView[] }) {
  const [queue, setQueue] = useState(receipts);
  const [pending, setPending] = useState(false);

  if (queue.length === 0) return null;
  const current = queue[0];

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

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-bg/95 px-6">
      <motion.div
        initial={{ scale: 1.06, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ duration: 0.45, ease: [0.34, 1.2, 0.64, 1] }}
        className="glass flex w-full max-w-sm flex-col gap-4 rounded-2xl p-6 text-center"
      >
        <div className="text-xs uppercase tracking-wide text-ink-muted">Receipt</div>
        <h2 className="text-lg font-semibold text-ink">{current.headline}</h2>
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
  );
}
