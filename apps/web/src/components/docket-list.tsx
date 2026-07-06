"use client";

import { useState } from "react";
import Link from "next/link";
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
      {surfaced.map((card) => (
        <div key={card.decisionEntryId} className="glass rounded-2xl px-4 py-3.5">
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
        </div>
      ))}
      {hiddenCount > 0 && (
        <p className="text-center text-xs text-ink-muted">+{hiddenCount} more behind these.</p>
      )}
    </div>
  );
}
