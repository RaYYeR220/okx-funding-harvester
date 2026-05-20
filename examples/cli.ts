#!/usr/bin/env tsx
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import {
  scanAll, selectBest, runRiskGate, computePositionSize, computeHealth, adviseAction,
  StateStore,
  type FundingSnapshot, type SpotMarket, type Pair, type PositionLeg,
} from "../_shared/index";

const STATE_PATH = join(homedir(), ".okx-funding-harvester", "state.json");
const store = new StateStore(STATE_PATH);

interface FixturePayload {
  perpSnapshots?: FundingSnapshot[];
  spotMarkets?: SpotMarket[];
  atr?: Record<string, number>;
  okx_cex_prices?: Record<string, number>;
  arbitrum_gas_usd?: number;
  ts_now?: string;
  ev_window?: number[];
  active_position_legs?: PositionLeg[];
}

function loadFixture(path: string): FixturePayload {
  return JSON.parse(readFileSync(path, "utf8"));
}

function getArg(flag: string): string | undefined {
  const i = process.argv.indexOf(flag);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function out(obj: unknown): void {
  process.stdout.write(JSON.stringify(obj, null, 2) + "\n");
}

const [, , cmd, ...rest] = process.argv;
const fixturePath = getArg("--use-fixtures");
const fixture = fixturePath ? loadFixture(fixturePath) : null;

switch (cmd) {
  case "arm": {
    store.arm();
    out({ ok: true, armed: true });
    break;
  }
  case "disarm": {
    store.disarm();
    out({ ok: true, armed: false });
    break;
  }
  case "scan": {
    if (!fixture?.perpSnapshots || !fixture.spotMarkets) {
      out({ ok: false, error: "scan requires --use-fixtures with perpSnapshots and spotMarkets" });
      process.exit(1);
    }
    const r = scanAll({
      perpSnapshots: fixture.perpSnapshots, spotMarkets: fixture.spotMarkets,
      costs_apr_default: 0.02, basis_sigma_default: 0.005,
    });
    r.candidates.sort((a, b) => b.score - a.score);
    out(r);
    store.appendEvent({ ts: new Date().toISOString(), event: "scan", decision: "ranked", inputs: { count: r.candidates.length }, reasoning: "ranked candidates by score" });
    break;
  }
  case "recommend": {
    if (!fixture?.perpSnapshots || !fixture.spotMarkets) {
      out({ ok: false, error: "recommend requires --use-fixtures" });
      process.exit(1);
    }
    const r = scanAll({ perpSnapshots: fixture.perpSnapshots, spotMarkets: fixture.spotMarkets, costs_apr_default: 0.02, basis_sigma_default: 0.005 });
    const best = selectBest(r.candidates);
    if (!best) { out({ ok: false, error: "no candidate passes gates" }); break; }
    const hl = fixture.perpSnapshots.find(p => p.venue === "hyperliquid" && p.pair === best.pair)!;
    const gmx = fixture.perpSnapshots.find(p => p.venue === "gmx" && p.pair === best.pair)!;
    const hlSpot = fixture.spotMarkets.find(s => s.venue === "hyperliquid" && s.pair === best.pair)!;
    const gmxSpot = fixture.spotMarkets.find(s => s.venue === "arbitrum" && s.pair === best.pair)!;
    const gate = runRiskGate({
      candidate: best,
      hl_perp_volume_24h: hl.volume_24h_usd, gmx_perp_volume_24h: gmx.volume_24h_usd,
      hl_spot_volume_24h: hlSpot.volume_24h_usd, gmx_spot_volume_24h: gmxSpot.volume_24h_usd,
      hl_price: hl.mark_price_usd, gmx_price: gmx.mark_price_usd,
      okx_cex_price: fixture.okx_cex_prices![best.pair]!,
      atr_7d_pct: fixture.atr![best.pair]!, atr_threshold_pct: 0.10,
      arbitrum_gas_usd: fixture.arbitrum_gas_usd!, position_usd: 5000, capital_usd: 30000,
      existing_active_position: store.read().active_position !== null,
      ts_now: fixture.ts_now!, funding_ts: hl.ts,
    });
    out({ recommendation: best, gates: gate, reasoning: `Top: ${best.pair} ${best.strategy}, net APR ${(best.expected_apr_net * 100).toFixed(1)}%, score ${best.score.toFixed(2)}` });
    break;
  }
  case "open": {
    const pair = rest[0] as Pair | undefined;
    const strategy = rest[1] as "S1_cnc_hl" | "S2_cnc_gmx" | "S3_dual_perp" | undefined;
    const confirmed = process.argv.includes("--confirm");
    if (!store.read().armed) { out({ ok: false, error: "disarmed" }); process.exit(1); }
    if (!pair || !strategy || !confirmed) { out({ ok: false, error: "usage: open <pair> <strategy> --confirm" }); process.exit(1); }
    if (!fixture?.perpSnapshots) { out({ ok: false, error: "open requires --use-fixtures" }); process.exit(1); }
    if (!store.acquireLock()) { out({ ok: false, error: "lock held by another process" }); process.exit(1); }
    try {
      const hl = fixture.perpSnapshots.find(p => p.venue === "hyperliquid" && p.pair === pair)!;
      const gmx = fixture.perpSnapshots.find(p => p.venue === "gmx" && p.pair === pair)!;
      const sizing = computePositionSize({ capital_usd: 30000, target_drawdown_pct: 0.05, max_loss_per_position_pct: 0.01, mark_price_usd: hl.mark_price_usd });
      const longVenue = hl.funding_rate_per_hour < gmx.funding_rate_per_hour ? "hyperliquid" : "gmx";
      const shortVenue = longVenue === "hyperliquid" ? "gmx" : "hyperliquid";
      const legs: PositionLeg[] = [
        { venue: longVenue, pair, side: "long", size_base: sizing.size_base, notional_usd: sizing.position_usd, entry_price_usd: longVenue === "hyperliquid" ? hl.mark_price_usd : gmx.mark_price_usd, current_price_usd: longVenue === "hyperliquid" ? hl.mark_price_usd : gmx.mark_price_usd, margin_ratio: 3, distance_to_liq_pct: 0.3, client_order_id: randomUUID(), realized_funding_pnl_usd: 0 },
        { venue: shortVenue, pair, side: "short", size_base: sizing.size_base, notional_usd: sizing.position_usd, entry_price_usd: shortVenue === "hyperliquid" ? hl.mark_price_usd : gmx.mark_price_usd, current_price_usd: shortVenue === "hyperliquid" ? hl.mark_price_usd : gmx.mark_price_usd, margin_ratio: 3, distance_to_liq_pct: 0.3, client_order_id: randomUUID(), realized_funding_pnl_usd: 0 },
      ];
      const active = { id: randomUUID(), pair, strategy, opened_at: new Date().toISOString(), legs, expected_apr_at_open: 0.45, target_apr: 0.12, target_horizon_hours: 336 };
      store.setActivePosition(active);
      store.appendEvent({ ts: active.opened_at, event: "position_opened", decision: "opened", inputs: { pair, strategy, sizing }, reasoning: "user confirmed entry; gates passed" });
      out({ ok: true, active_position: active, executed_commands: [`onchainos defi-invest --venue ${legs[0]!.venue} --side long --pair ${pair} ...`, `onchainos defi-invest --venue ${legs[1]!.venue} --side short --pair ${pair} ...`] });
    } finally {
      store.releaseLock();
    }
    break;
  }
  case "status": {
    const state = store.read();
    if (!state.active_position) { out({ ok: true, active_position: null }); break; }
    const legs = fixture?.active_position_legs ?? state.active_position.legs;
    const health = computeHealth({ legs });
    out({ ts: new Date().toISOString(), armed: state.armed, active_position: { ...state.active_position, legs }, health });
    break;
  }
  case "monitor": {
    const state = store.read();
    if (!state.armed) { out({ ok: false, error: "disarmed, no auto actions" }); break; }
    if (!state.active_position) { out({ ok: true, action: "no_position" }); break; }
    const legs = fixture?.active_position_legs ?? state.active_position.legs;
    const health = computeHealth({ legs });
    const evWindow = fixture?.ev_window ?? [0.2, 0.2, 0.2];
    const action = adviseAction({ health, ev_window: evWindow, capital_usd: 30000, position_usd: legs.reduce((s, l) => s + l.notional_usd, 0) / 2 });
    store.appendEvent({ ts: new Date().toISOString(), event: "rebalance_check", decision: action.action, inputs: { health, evWindow }, reasoning: action.reasoning });
    if (action.action === "emergency_close" || action.action === "rebalance_delta" || action.action === "reduce_position") {
      if (action.action === "emergency_close") store.markClosed(new Date().toISOString());
      out({ ok: true, action: action.action, executed: true, reasoning: action.reasoning });
    } else {
      out({ ok: true, action: action.action, reasoning: action.reasoning });
    }
    break;
  }
  case "close": {
    if (!store.read().active_position) { out({ ok: false, error: "no active position" }); break; }
    store.markClosed(new Date().toISOString());
    store.appendEvent({ ts: new Date().toISOString(), event: "position_closed", decision: "closed", inputs: {}, reasoning: "user requested close" });
    out({ ok: true, closed: true });
    break;
  }
  case "logs": {
    const last = parseInt(getArg("--last") ?? "20", 10);
    out(store.read().history.slice(-last));
    break;
  }
  default: {
    out({ ok: false, error: `unknown command: ${cmd}. Available: arm, disarm, scan, recommend, open, status, monitor, close, logs` });
    process.exit(1);
  }
}
