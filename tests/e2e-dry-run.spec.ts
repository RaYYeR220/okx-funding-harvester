import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { scanAll, selectBest, computeHealth, adviseAction, runRiskGate } from "../_shared/index";
import type { FundingSnapshot, SpotMarket, PositionLeg } from "../_shared/types";

const FIXTURES = join(import.meta.dirname, "fixtures");

function loadFixture(name: string): unknown {
  return JSON.parse(readFileSync(join(FIXTURES, name), "utf8"));
}

describe("E2E dry-run", () => {
  it("scenario-1: SOL S3_dual_perp wins, gates pass, emergency_close fires after flip", () => {
    const s1 = loadFixture("scenario-1.json") as {
      perpSnapshots: FundingSnapshot[]; spotMarkets: SpotMarket[];
      atr: Record<string, number>; okx_cex_prices: Record<string, number>;
      arbitrum_gas_usd: number; ts_now: string;
    };

    const scan = scanAll({
      perpSnapshots: s1.perpSnapshots, spotMarkets: s1.spotMarkets,
      costs_apr_default: 0.02, basis_sigma_default: 0.005,
    });

    const best = selectBest(scan.candidates);
    expect(best).not.toBeNull();
    expect(best!.pair).toBe("SOL");
    expect(best!.strategy).toBe("S3_dual_perp");

    const hl = s1.perpSnapshots.find(p => p.venue === "hyperliquid" && p.pair === best!.pair)!;
    const gmx = s1.perpSnapshots.find(p => p.venue === "gmx" && p.pair === best!.pair)!;
    const hlSpot = s1.spotMarkets.find(s => s.venue === "hyperliquid" && s.pair === best!.pair)!;
    const gmxSpot = s1.spotMarkets.find(s => s.venue === "arbitrum" && s.pair === best!.pair)!;

    const gate = runRiskGate({
      candidate: best!,
      hl_perp_volume_24h: hl.volume_24h_usd, gmx_perp_volume_24h: gmx.volume_24h_usd,
      hl_spot_volume_24h: hlSpot.volume_24h_usd, gmx_spot_volume_24h: gmxSpot.volume_24h_usd,
      hl_price: hl.mark_price_usd, gmx_price: gmx.mark_price_usd,
      okx_cex_price: s1.okx_cex_prices[best!.pair]!,
      atr_7d_pct: s1.atr[best!.pair]!, atr_threshold_pct: 0.10,
      arbitrum_gas_usd: s1.arbitrum_gas_usd, position_usd: 5000, capital_usd: 30000,
      existing_active_position: false,
      ts_now: s1.ts_now, funding_ts: hl.ts,
    });
    expect(gate.all_passed).toBe(true);

    const flip = loadFixture("scenario-1-funding-flip.json") as { ev_window: number[]; active_position_legs: PositionLeg[] };
    const health = computeHealth({ legs: flip.active_position_legs });
    const action = adviseAction({ health, ev_window: flip.ev_window, capital_usd: 30000, position_usd: 5000 });
    expect(action.action).toBe("emergency_close");
  });
});
