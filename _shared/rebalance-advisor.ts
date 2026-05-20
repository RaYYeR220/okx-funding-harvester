import { HARD_LIMITS } from "./types";
import type { HealthResult } from "./position-health";

export interface AdvisorInputs {
  health: HealthResult;
  ev_window: number[];
  capital_usd: number;
  position_usd: number;
}

export type AdvisorAction = "no_action" | "rebalance_delta" | "reduce_position" | "emergency_close";

export interface AdvisorOutput {
  action: AdvisorAction;
  reasoning: string;
}

export function adviseAction(i: AdvisorInputs): AdvisorOutput {
  if (i.health.needs_emergency_close) {
    return { action: "emergency_close", reasoning: `health critical: distance_to_liq=${i.health.min_distance_to_liq_pct.toFixed(3)} or paused market` };
  }
  if (i.health.unrealized_pnl_usd < -i.capital_usd * 0.05) {
    return { action: "emergency_close", reasoning: `unrealized loss ${i.health.unrealized_pnl_usd.toFixed(2)} exceeds 5% of capital ${i.capital_usd}` };
  }
  if (i.ev_window.length >= 3 && i.ev_window.slice(-3).every((v) => v < 0)) {
    return { action: "emergency_close", reasoning: `EV negative on 3 consecutive snapshots: ${i.ev_window.slice(-3).join(", ")}` };
  }
  if (i.health.needs_reduce) {
    return { action: "reduce_position", reasoning: `margin_ratio ${i.health.min_margin_ratio.toFixed(2)} below ${HARD_LIMITS.EMERGENCY_MARGIN_RATIO}` };
  }
  if (i.health.delta_net_pct > HARD_LIMITS.REBALANCE_DELTA_THRESHOLD) {
    return { action: "rebalance_delta", reasoning: `delta_net ${(i.health.delta_net_pct * 100).toFixed(2)}% exceeds threshold ${HARD_LIMITS.REBALANCE_DELTA_THRESHOLD * 100}%` };
  }
  return { action: "no_action", reasoning: "position healthy, EV positive, delta within band" };
}
