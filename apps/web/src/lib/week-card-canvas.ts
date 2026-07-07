import type { WeekCardView } from "@/lib/actions/week-cards";

const WIDTH = 1080;
const HEIGHT = 1350;

/**
 * Renders a Week Card to a 1080x1350 PNG using the native Canvas 2D API --
 * no image-generation dependency (html-to-image, Puppeteer) is added for
 * this, matching this project's established minimal-new-dependency bias.
 * "Ink-on-paper": deliberately an off-white background with dark text, a
 * visual departure from the app's own dark WOW-factor theme, since the
 * exported artifact is meant to read like a printed receipt, not an app
 * screenshot. The Judgment Rating never appears here (Integrity
 * Constitution: never social, never on the shareable image).
 */
export function renderWeekCardToCanvas(card: WeekCardView, canvas: HTMLCanvasElement): void {
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#f4f1ea";
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.fillStyle = "#1a1a1a";

  ctx.font = "600 40px Georgia, serif";
  ctx.fillText(`Week of ${card.weekStartDate}`, 80, 140);

  ctx.font = "28px Georgia, serif";
  ctx.fillText(card.variant === "hard_week" ? "Evidence of a hard week" : "Evidence panel", 80, 220);

  const evidenceLines = [
    `${card.evidence.promises_kept}/${card.evidence.promises_total} promises kept`,
    `${card.evidence.decisions_graded} decisions graded`,
    `${card.evidence.checklist_runs_completed} checklist runs completed`,
  ];
  evidenceLines.forEach((line, i) => ctx.fillText(line, 80, 300 + i * 50));

  ctx.strokeStyle = "#c9c2b2";
  ctx.beginPath();
  ctx.moveTo(80, 500);
  ctx.lineTo(WIDTH - 80, 500);
  ctx.stroke();

  if (card.receiptQuote) {
    ctx.font = "italic 32px Georgia, serif";
    wrapText(ctx, `"${card.receiptQuote}"`, 80, 580, WIDTH - 160, 44);
  }

  if (card.identitySentence) {
    ctx.strokeStyle = "#c9c2b2";
    ctx.beginPath();
    ctx.moveTo(80, 900);
    ctx.lineTo(WIDTH - 80, 900);
    ctx.stroke();

    ctx.font = "600 32px Georgia, serif";
    wrapText(ctx, card.identitySentence, 80, 980, WIDTH - 160, 44);
  }
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxWidth: number, lineHeight: number): void {
  const words = text.split(" ");
  let line = "";
  let cursorY = y;
  for (const word of words) {
    const testLine = line ? `${line} ${word}` : word;
    if (ctx.measureText(testLine).width > maxWidth && line) {
      ctx.fillText(line, x, cursorY);
      line = word;
      cursorY += lineHeight;
    } else {
      line = testLine;
    }
  }
  if (line) ctx.fillText(line, x, cursorY);
}

export function downloadCanvasAsPng(canvas: HTMLCanvasElement, filename: string): void {
  canvas.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }, "image/png");
}
