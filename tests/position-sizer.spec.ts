import { describe, it, expect } from "vitest";
import { computePositionSize, type SizingInputs } from "../_shared/position-sizer";
import { HARD_LIMITS } from "../_shared/types";

const base: SizingInputs = {
  capital_usd: 10_000,
  target_drawdown_pct: 0.05,
  max_loss_per_position_pct: 0.01,
  mark_price_usd: 3000,
};

describe("computePositionSize", () => {
  it("uses risk-per-trade formula by default", () => {
    const r = computePositionSize(base);
    expect(r.position_usd).toBeCloseTo(10_000 * Math.min(0.25, 0.05 / 0.01), 5);
  });

  it("clamps at MAX_POSITION_PCT", () => {
    const r = computePositionSize({ ...base, target_drawdown_pct: 1.0, max_loss_per_position_pct: 0.001 });
    expect(r.position_usd).toBeLessThanOrEqual(base.capital_usd * HARD_LIMITS.MAX_POSITION_PCT + 1e-6);
  });

  it("returns size_base in asset units", () => {
    const r = computePositionSize({ ...base, capital_usd: 6000 });
    expect(r.size_base * base.mark_price_usd).toBeCloseTo(r.position_usd, 4);
  });

  it("returns zero if capital is zero", () => {
    const r = computePositionSize({ ...base, capital_usd: 0 });
    expect(r.position_usd).toBe(0);
    expect(r.size_base).toBe(0);
  });
});
