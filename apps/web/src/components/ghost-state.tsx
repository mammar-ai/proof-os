import Link from "next/link";

interface GhostStateProps {
  copy: string;
  ctaLabel: string;
  ctaHref: string;
  progress?: { current: number; target: number; label: string };
  children: React.ReactNode;
}

/**
 * Shared shape for every empty/locked screen (experience doc S5.5): a
 * watermarked EXAMPLE preview, an optional real progress meter, one CTA,
 * and the exact copy line. Each caller supplies its own small preview
 * (an example 7-day grid, sparkline, checklist, curve, etc.) as children.
 */
export function GhostState({ copy, ctaLabel, ctaHref, progress, children }: GhostStateProps) {
  return (
    <div className="glass flex flex-col items-center gap-4 rounded-2xl px-5 py-8 text-center">
      <div className="ghost-watermark w-full" aria-hidden="true">{children}</div>

      {progress && (
        <div className="flex w-full max-w-40 flex-col items-center gap-1">
          <span className="tabular text-[11px] text-ink-muted">{progress.label}</span>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-ink-muted/20">
            <div
              className="gradient-accent h-full rounded-full"
              style={{ width: `${Math.min(100, (progress.current / progress.target) * 100)}%` }}
            />
          </div>
        </div>
      )}

      <p className="text-sm text-ink-muted">{copy}</p>

      <Link href={ctaHref} className="gradient-accent rounded-xl px-4 py-2 text-sm font-medium text-bg">
        {ctaLabel}
      </Link>
    </div>
  );
}
