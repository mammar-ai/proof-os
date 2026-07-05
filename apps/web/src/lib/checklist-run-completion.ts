/**
 * A run counts as complete only when every item on the checklist is checked.
 * A checklist with zero items is never "complete" -- there's nothing to prove.
 */
export function isRunComplete(totalItemCount: number, checkedItemCount: number): boolean {
  return totalItemCount > 0 && checkedItemCount === totalItemCount;
}
