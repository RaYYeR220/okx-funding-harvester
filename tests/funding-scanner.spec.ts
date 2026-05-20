import { describe, it, expect } from "vitest";
import { computeCandidate, scanAll, type ScanInputs } from "../_shared/funding-scanner";
import type { FundingSnapshot, Pair } from "../_shared/types";

function snap(venue: "hyperliquid" | "gmx", pair: Pair, fundingPerHour: number, price = 3000, vol = 50_000_000): FundingSnapshot {
  return {
    venue, pair,
    funding_rate_per_hour: fundingPerHour,
    funding_apr_estimate: fundingPerHour * 24 * 365,
    mark_price_usd: price,
    volume_24h_usd: vol,
    ts: "2026-05-19T12:00:00Z",
  };
}

describe("computeCandidate", () => {
  it("S1 (C&C HL): positive funding → positive EV", () => {
    const c = computeCandidate({
      pair: "ETH", strategy: "S1_cnc_hl",
      hlPerp: snap("hyperliquid", "ETH", 0.0001),
      gmxPerp: snap("gmx", "ETH", 0.00002),
      hlSpotAvailable: true, gmxSpotAvailable: true,
      hlSpotVolume: 20_000_000, gmxSpotVolume: 20_000_000,
      costs_apr: 0.02, basis_sigma: 0,
    });
    expect(c.expected_apr_net).toBeGreaterThan(0);
    expect(c.legs.length).toBe(2);
  });

  it("S3 (Dual-Perp): captures both funding sides", () => {
    const c = computeCandidate({
      pair: "ETH", strategy: "S3_dual_perp",
      hlPerp: snap("hyperliquid", "ETH", -0.00005),
      gmxPerp: snap("gmx", "ETH", 0.00010),
      hlSpotAvailable: true, gmxSpotAvailable: true,
      hlSpotVolume: 20_000_000, gmxSpotVolume: 20_000_000,
      costs_apr: 0.03, basis_sigma: 0.01,
    });
    expect(c.expected_apr_gross).toBeCloseTo((0.00010 - (-0.00005)) * 24 * 365, 5);
    expect(c.expected_apr_net).toBeCloseTo(c.expected_apr_gross - 0.03, 5);
    expect(c.legs.find((l) => l.venue === "hyperliquid")?.side).toBe("long");
    expect(c.legs.find((l) => l.venue === "gmx")?.side).toBe("short");
  });

  it("negative funding on C&C HL → negative EV", () => {
    const c = computeCandidate({
      pair: "ETH", strategy: "S1_cnc_hl",
      hlPerp: snap("hyperliquid", "ETH", -0.0001),
      gmxPerp: snap("gmx", "ETH", 0.00002),
      hlSpotAvailable: true, gmxSpotAvailable: true,
      hlSpotVolume: 20_000_000, gmxSpotVolume: 20_000_000,
      costs_apr: 0.02, basis_sigma: 0,
    });
    expect(c.expected_apr_net).toBeLessThan(0);
  });
});

describe("scanAll", () => {
  it("produces 18 candidates (6 pairs × 3 strategies)", () => {
    const pairs: Pair[] = ["ETH", "BTC", "SOL", "ARB", "LINK", "AVAX"];
    const inputs: ScanInputs = {
      perpSnapshots: pairs.flatMap((p) => [snap("hyperliquid", p, 0.00005), snap("gmx", p, 0.00003)]),
      spotMarkets: pairs.flatMap((p) => [
        { venue: "hyperliquid" as const, pair: p, price_usd: 3000, volume_24h_usd: 20_000_000, available: true },
        { venue: "arbitrum" as const, pair: p, price_usd: 3000, volume_24h_usd: 20_000_000, available: true },
      ]),
      costs_apr_default: 0.02,
      basis_sigma_default: 0.005,
    };
    const r = scanAll(inputs);
    expect(r.candidates).toHaveLength(18);
  });

  it("missing spot for a pair on HL marks S1 candidates with gates_passed=false later", () => {
    const inputs: ScanInputs = {
      perpSnapshots: [snap("hyperliquid", "ETH", 0.0001), snap("gmx", "ETH", 0.0001)],
      spotMarkets: [
        { venue: "hyperliquid" as const, pair: "ETH" as Pair, price_usd: 3000, volume_24h_usd: 20_000_000, available: false },
        { venue: "arbitrum" as const, pair: "ETH" as Pair, price_usd: 3000, volume_24h_usd: 20_000_000, available: true },
      ],
      costs_apr_default: 0.02,
      basis_sigma_default: 0.005,
    };
    const r = scanAll({ ...inputs, pairs: ["ETH"] });
    const s1 = r.candidates.find((c) => c.strategy === "S1_cnc_hl");
    expect(s1).toBeDefined();
    expect(s1!.gates_passed).toBe(false);
    expect(s1!.gate_details["spot_available"]?.pass).toBe(false);
  });
});
