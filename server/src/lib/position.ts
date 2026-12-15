/**
 * Fractional ordering: each list/card has a float `position`.
 * Moving an item only updates that one row: new position = midpoint of its new neighbours.
 * If the gap gets too small we renumber the whole column (rare).
 */
export const STEP = 1024;
export const MIN_GAP = 1e-6;

export function positionBetween(before: number | null, after: number | null): number {
  if (before === null && after === null) return STEP;
  if (before === null) return after! / 2;
  if (after === null) return before + STEP;
  return (before + after) / 2;
}

export function needsRebalance(before: number | null, after: number | null) {
  return before !== null && after !== null && after - before < MIN_GAP;
}
