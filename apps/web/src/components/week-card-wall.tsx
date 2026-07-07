"use client";

import { useRef } from "react";
import type { WeekCardView } from "@/lib/actions/week-cards";
import { renderWeekCardToCanvas, downloadCanvasAsPng } from "@/lib/week-card-canvas";
import { GhostState } from "@/components/ghost-state";

export function WeekCardWall({ cards }: { cards: WeekCardView[] }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  function handleExport(card: WeekCardView) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    renderWeekCardToCanvas(card, canvas);
    downloadCanvasAsPng(canvas, `week-card-${card.weekStartDate}.png`);
  }

  if (cards.length === 0) {
    return (
      <GhostState copy="Your first Week Card appears after your first weekly review." ctaLabel="Start a weekly review" ctaHref="/weekly-review">
        <div className="glass rounded-2xl p-5 text-left text-sm text-ink-muted">Week of March 2 — 5/6 promises kept</div>
      </GhostState>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <canvas ref={canvasRef} className="hidden" aria-hidden="true" />
      {cards.map((card) => (
        <div key={card.id} className="glass flex flex-col gap-3 rounded-2xl p-5">
          <div className="text-xs uppercase tracking-wide text-ink-muted">Week of {card.weekStartDate}</div>
          <div className="text-sm text-ink">
            {card.evidence.promises_kept}/{card.evidence.promises_total} promises kept · {card.evidence.decisions_graded} decisions graded ·{" "}
            {card.evidence.checklist_runs_completed} checklists completed
          </div>
          {card.receiptQuote && <div className="text-sm italic text-ink-muted">&quot;{card.receiptQuote}&quot;</div>}
          {card.identitySentence && <div className="text-sm text-ink">{card.identitySentence}</div>}
          <button onClick={() => handleExport(card)} className="gradient-accent w-fit rounded-xl px-4 py-2 text-xs font-medium text-bg">
            Export as image
          </button>
        </div>
      ))}
    </div>
  );
}
