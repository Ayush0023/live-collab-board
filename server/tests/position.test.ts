import { describe, expect, it } from "vitest";
import { needsRebalance, positionBetween, STEP } from "../src/lib/position.js";

describe("fractional positions", () => {
  it("places items at the ends and in the middle", () => {
    expect(positionBetween(null, null)).toBe(STEP);
    expect(positionBetween(STEP, null)).toBe(2 * STEP);
    expect(positionBetween(null, STEP)).toBe(STEP / 2);
    expect(positionBetween(1, 2)).toBe(1.5);
  });
  it("asks for a rebalance only when the gap is tiny", () => {
    expect(needsRebalance(1, 2)).toBe(false);
    expect(needsRebalance(1, 1 + 1e-9)).toBe(true);
    expect(needsRebalance(null, 1)).toBe(false);
  });
});
