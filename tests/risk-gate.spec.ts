import { describe, it, expect } from "vitest";
import { runRiskGate, type RiskGateInputs } from "../_shared/risk-gate";
import { HARD_LIMITS } from "../_shared/types";

const ok: RiskGateInputs = {
  candidate: {
    pair: "ETH", strategy: "S3_dual_perp",
    legs: [{ venue: "hyperliquid", side: "long", funding_apr: -0.1 }, { venue: "gmx", side: "short", funding_apr: 0.2 }],
    expected_apr_gross: 0.3, expected_costs_apr: 0.02, expected_apr_net: 0.28,
    risk_proxy: 0.15, score: 1.86, gates_passed: true, gate_details: {},
  },
  hl_perp_volume_24h: 50_000_000, gmx_perp_volume_24h: 50_000_000,
  hl_spot_volume_24h: 20_000_000, gmx_spot_volume_24h: 20_000_000,
  hl_price: 3000, gmx_price: 3000.5, okx_cex_price: 3000.2,
  atr_7d_pct: 0.04, atr_threshold_pct: 0.10,
  arbitrum_gas_usd: 5, position_usd: 5000,
  capital_usd: 30000, // Fixed from plan's 10000: 5000/10000=50% > MAX_POSITION_PCT=25%; 5000/30000≈16.7% passes
  existing_active_position: false,
  ts_now: "2026-05-19T12:00:00Z", funding_ts: "2026-05-19T11:59:30Z",
};

describe("runRiskGate", () => {
  it("all 11 checks pass on healthy inputs", () => {
    const r = runRiskGate(ok);
    expect(r.all_passed).toBe(true);
    expect(Object.values(r.checks).every((c) => c.pass)).toBe(true);
  });

  it("fails when pair not in whitelist", () => {
    const r = runRiskGate({ ...ok, candidate: { ...ok.candidate, pair: "DOGE" as never } });
    expect(r.checks["pair_in_whitelist"]?.pass).toBe(false);
    expect(r.all_passed).toBe(false);
  });

  it("fails when EV below threshold", () => {
    const r = runRiskGate({ ...ok, candidate: { ...ok.candidate, expected_apr_net: 0.05 } });
    expect(r.checks["min_ev"]?.pass).toBe(false);
  });

  it("fails when oracle divergence > 2%", () => {
    const r = runRiskGate({ ...ok, hl_price: 3000, gmx_price: 3100, okx_cex_price: 3000 });
    expect(r.checks["oracle_divergence"]?.pass).toBe(false);
  });

  it("fails on stale funding snapshot (>1 min)", () => {
    const r = runRiskGate({ ...ok, funding_ts: "2026-05-19T11:55:00Z" });
    expect(r.checks["funding_fresh"]?.pass).toBe(false);
  });

  it("fails when position > MAX_POSITION_PCT", () => {
    const r = runRiskGate({ ...ok, position_usd: 9000, capital_usd: 10000 });
    expect(r.checks["position_size"]?.pass).toBe(false);
  });

  it("fails when perp volume below threshold", () => {
    const r = runRiskGate({ ...ok, hl_perp_volume_24h: 1_000_000 });
    expect(r.checks["perp_volume"]?.pass).toBe(false);
  });

  it("fails when spot volume below threshold for C&C", () => {
    const r = runRiskGate({ ...ok, candidate: { ...ok.candidate, strategy: "S1_cnc_hl" }, hl_spot_volume_24h: 100_000 });
    expect(r.checks["spot_volume"]?.pass).toBe(false);
  });

  it("fails when gas exceeds cap", () => {
    const r = runRiskGate({ ...ok, arbitrum_gas_usd: 100, position_usd: 5000 });
    expect(r.checks["gas_cap"]?.pass).toBe(false);
  });

  it("fails on existing active position", () => {
    const r = runRiskGate({ ...ok, existing_active_position: true });
    expect(r.checks["no_active_position"]?.pass).toBe(false);
  });

  it("fails on high ATR (volatility shock)", () => {
    const r = runRiskGate({ ...ok, atr_7d_pct: 0.20 });
    expect(r.checks["atr_threshold"]?.pass).toBe(false);
  });
});
