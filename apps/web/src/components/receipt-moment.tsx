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
    // No corresponding close-on-empty branch here: dismiss() below already
    // calls dialogRef.current.close() on every successful acknowledge --
    // including the last queued receipt -- which runs the dialog's actual
    // close algorithm (the one that fires the "close" event and restores
    // focus to whatever was focused before the dialog opened). By the time
    // the queue empties and this component unmounts the <dialog> outright,
    // that job is already done; the HTML spec's node-removal steps only
    // need to revert inert/top-layer state at that point, which they do on
    // their own without any focus-restoration implications.
  }, [current]);

  async function dismiss() {
    if (pending) return;
    setPending(true);
    const ok = await acknowledgeReceipt(current.id);
    setPending(false);
    if (ok) {
      // Explicitly run the dialog's close algorithm -- rather than relying
      // on the element eventually being removed from the DOM once the
      // queue empties -- so focus actually restores to whatever was
      // focused before the takeover appeared, and so the native "close"
      // event fires. If another receipt is still queued, the useEffect
      // above sees `!dialog.open` on the next render and reopens it via
      // showModal() for that item.
      dialogRef.current?.close();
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
      // aria-modal="true" is technically redundant once showModal() is used
      // (the implicit dialog role already carries aria-modal semantics per
      // the HTML AAM spec on modern browsers/AT), but is kept explicitly for
      // older-browser/AT robustness -- unlike the *actual* redundant
      // role="dialog" attribute, which is deliberately left off (see the
      // task note eslint-plugin-jsx-a11y's no-redundant-roles rule would
      // flag on top of the element's own implicit role).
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
