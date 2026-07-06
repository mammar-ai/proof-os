const LAWS = [
  "Nothing counts from opening or reading the app — only completed acts.",
  "Money can never buy a ring day, a freeze, or rating — ever.",
  'Self-reports pay nothing: grading yourself "bad" costs exactly nothing vs "good".',
  "Confidence % and expected outcome are immutable once sealed.",
  "Every celebratory moment carries a tappable receipt.",
  "Notifications only ever reference an artifact the user created.",
];

export function StepConstitution({ onDone }: { onDone: () => void }) {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold text-ink">How the game can't lie to you</h1>
      <p className="text-sm text-ink-muted">Six laws. They bind the product, not you.</p>
      <div className="glass flex flex-col divide-y divide-ink-muted/15 rounded-2xl px-4">
        {LAWS.map((law, i) => (
          <div key={law} className="flex gap-3 py-3">
            <span className="tabular text-sm text-ink-muted">{i + 1}</span>
            <span className="text-sm text-ink">{law}</span>
          </div>
        ))}
      </div>
      <button onClick={onDone} className="gradient-accent rounded-xl py-3 text-sm font-medium text-bg">
        Understood
      </button>
    </div>
  );
}
