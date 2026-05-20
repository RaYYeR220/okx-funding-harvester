import { describe, it, expect } from "vitest";
import { selectBest, shouldSwitch } from "../_shared/strategy-selector";
import type { Candidate } from "../_shared/types";

function cand(pair: string, strat: string, score: number, gatesPassed = true, net = 0.2): Candidate {
  return {
    pair: pair as Candidate["pair"],
    strategy: strat as Candidate["strategy"],
    legs: [],
    expected_apr_gross: net + 0.02,
    expected_costs_apr: 0.02,
    expected_apr_net: net,
    risk_proxy: net / Math.max(score, 0.0001),
    score,
    gates_passed: gatesPassed,
    gate_details: {},
  };
}

describe("selectBest", () => {
  it("returns highest-score candidate with gates passed", () => {
    const cs = [cand("ETH", "S1_cnc_hl", 1.0), cand("SOL", "S3_dual_perp", 2.5), cand("BTC", "S2_cnc_gmx", 1.8)];
    const best = selectBest(cs);
    expect(best?.pair).toBe("SOL");
  });

  it("excludes candidates with failed gates", () => {
    const cs = [cand("ETH", "S1_cnc_hl", 3.0, false), cand("SOL", "S3_dual_perp", 1.5, true)];
    const best = selectBest(cs);
    expect(best?.pair).toBe("SOL");
  });

  it("returns null if no candidate passes gates", () => {
    const cs = [cand("ETH", "S1_cnc_hl", 3.0, false)];
    expect(selectBest(cs)).toBeNull();
  });

  it("tie-break prefers S3 (capital efficiency)", () => {
    const cs = [cand("ETH", "S1_cnc_hl", 2.0), cand("ETH", "S3_dual_perp", 2.0)];
    const best = selectBest(cs);
    expect(best?.strategy).toBe("S3_dual_perp");
  });
});

describe("shouldSwitch (hysteresis)", () => {
  it("switches when new score > current × 1.2", () => {
    const current = cand("ETH", "S1_cnc_hl", 1.0);
    const next = cand("SOL", "S3_dual_perp", 1.3);
    expect(shouldSwitch(current, next)).toBe(true);
  });

  it("does not switch within hysteresis band", () => {
    const current = cand("ETH", "S1_cnc_hl", 1.0);
    const next = cand("SOL", "S3_dual_perp", 1.15);
    expect(shouldSwitch(current, next)).toBe(false);
  });

  it("does not switch to lower score", () => {
    const current = cand("ETH", "S1_cnc_hl", 1.5);
    const next = cand("SOL", "S3_dual_perp", 1.4);
    expect(shouldSwitch(current, next)).toBe(false);
  });
});
