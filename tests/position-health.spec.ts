import { describe, it, expect } from "vitest";
import { computeHealth, type HealthInputs } from "../_shared/position-health";
import type { PositionLeg } from "../_shared/types";

function leg(side: "long" | "short", entry: number, current: number, size = 1.0): PositionLeg {
  return {
    venue: "hyperliquid", pair: "ETH", side,
    size_base: size, notional_usd: size * current,
    entry_price_usd: entry, current_price_usd: current,
    margin_ratio: 3.0, distance_to_liq_pct: 0.3,
    client_order_id: "x", realized_funding_pnl_usd: 0,
  };
}

describe("computeHealth", () => {
  it("delta near zero for matched legs (S3)", () => {
    const inputs: HealthInputs = { legs: [leg("long", 3000, 3100), leg("short", 3000, 3100)] };
    const h = computeHealth(inputs);
    expect(Math.abs(h.delta_net_pct)).toBeLessThan(0.01);
  });

  it("flags reduce when any margin_ratio < EMERGENCY threshold", () => {
    const l1 = leg("long", 3000, 2700);
    l1.margin_ratio = 1.2;
    l1.distance_to_liq_pct = 0.10;
    const h = computeHealth({ legs: [l1, leg("short", 3000, 2700)] });
    expect(h.needs_reduce).toBe(true);
  });

  it("flags emergency_close when distance_to_liq < MIN_DISTANCE_TO_LIQ", () => {
    const l1 = leg("long", 3000, 2800);
    l1.distance_to_liq_pct = 0.05;
    const h = computeHealth({ legs: [l1, leg("short", 3000, 2800)] });
    expect(h.needs_emergency_close).toBe(true);
  });

  it("sums realized funding PnL across legs", () => {
    const l1 = leg("long", 3000, 3000); l1.realized_funding_pnl_usd = 12.5;
    const l2 = leg("short", 3000, 3000); l2.realized_funding_pnl_usd = 7.5;
    const h = computeHealth({ legs: [l1, l2] });
    expect(h.realized_funding_pnl_usd).toBe(20);
  });
});
