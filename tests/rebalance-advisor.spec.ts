import { describe, it, expect } from "vitest";
import { adviseAction, type AdvisorInputs } from "../_shared/rebalance-advisor";

const baseHealth = {
  delta_net_pct: 0.01,
  unrealized_pnl_usd: 0,
  realized_funding_pnl_usd: 10,
  min_margin_ratio: 3,
  min_distance_to_liq_pct: 0.3,
  needs_reduce: false,
  needs_emergency_close: false,
  health_label: "OK" as const,
};

describe("adviseAction", () => {
  it("returns no_action when healthy and EV positive", () => {
    const a = adviseAction({ health: baseHealth, ev_window: [0.2, 0.2, 0.2], capital_usd: 10_000, position_usd: 2000 });
    expect(a.action).toBe("no_action");
  });

  it("returns emergency_close on health critical", () => {
    const a = adviseAction({
      health: { ...baseHealth, needs_emergency_close: true, health_label: "CRITICAL" },
      ev_window: [0.2, 0.2, 0.2], capital_usd: 10_000, position_usd: 2000,
    });
    expect(a.action).toBe("emergency_close");
  });

  it("returns rebalance when delta exceeds threshold", () => {
    const a = adviseAction({
      health: { ...baseHealth, delta_net_pct: 0.05 },
      ev_window: [0.2, 0.2, 0.2], capital_usd: 10_000, position_usd: 2000,
    });
    expect(a.action).toBe("rebalance_delta");
  });

  it("returns emergency_close when EV negative 3x in a row", () => {
    const a = adviseAction({
      health: baseHealth,
      ev_window: [-0.05, -0.03, -0.04], capital_usd: 10_000, position_usd: 2000,
    });
    expect(a.action).toBe("emergency_close");
  });

  it("does not emergency_close if only 2 of 3 EVs negative", () => {
    const a = adviseAction({
      health: baseHealth,
      ev_window: [0.05, -0.03, -0.04], capital_usd: 10_000, position_usd: 2000,
    });
    expect(a.action).not.toBe("emergency_close");
  });

  it("returns emergency_close on unrealized loss > 5% of capital", () => {
    const a = adviseAction({
      health: { ...baseHealth, unrealized_pnl_usd: -600 },
      ev_window: [0.2, 0.2, 0.2], capital_usd: 10_000, position_usd: 2000,
    });
    expect(a.action).toBe("emergency_close");
  });
});
