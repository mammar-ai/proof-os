import { GhostState } from "@/components/ghost-state";
import type { ReceiptView } from "@/lib/actions/receipts";

export function ReceiptsLedger({ receipts }: { receipts: ReceiptView[] }) {
  if (receipts.length === 0) {
    return (
      <GhostState
        copy="Receipts print when a number beats your own baseline. Nothing yet — that's honest."
        ctaLabel="Log today's metric"
        ctaHref="/metrics"
      >
        <div className="glass rounded-2xl px-4 py-3 text-left text-xs text-ink">
          <div className="font-medium">Deep work: highest entry in 90 days</div>
          <div className="text-ink-muted">4.1% above the previous max</div>
        </div>
      </GhostState>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      {receipts.map((r) => (
        <div key={r.id} className="glass rounded-2xl px-4 py-3">
          <div className="text-sm text-ink">{r.headline}</div>
          {r.mathDetail && <div className="mt-1 text-xs text-ink-muted">{r.mathDetail}</div>}
          <div className="mt-1 text-[10px] text-ink-muted">{new Date(r.firedAt).toLocaleDateString()}</div>
        </div>
      ))}
    </div>
  );
}
