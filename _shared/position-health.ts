import { HARD_LIMITS, type PositionLeg } from "./types";

export interface HealthInputs {
  legs: PositionLeg[];
}

export interface HealthResult {
  delta_net_pct: number;
  unrealized_pnl_usd: number;
  realized_funding_pnl_usd: number;
  min_margin_ratio: number;
  min_distance_to_liq_pct: number;
  needs_reduce: boolean;
  needs_emergency_close: boolean;
  health_label: "OK" | "WARN" | "CRITICAL";
}

export function computeHealth(i: HealthInputs): HealthResult {
  let netBase = 0;
  let totalNotional = 0;
  let unrealized = 0;
  let realized = 0;
  let minMargin = Number.POSITIVE_INFINITY;
  let minDistLiq = Number.POSITIVE_INFINITY;

  for (const l of i.legs) {
    const directional = l.side === "long" ? +1 : -1;
    netBase += directional * l.size_base;
    totalNotional += l.notional_usd;
    unrealized += directional * (l.current_price_usd - l.entry_price_usd) * l.size_base;
    realized += l.realized_funding_pnl_usd;
    minMargin = Math.min(minMargin, l.margin_ratio);
    minDistLiq = Math.min(minDistLiq, l.distance_to_liq_pct);
  }

  const delta_net_pct = totalNotional > 0
    ? Math.abs(netBase * (i.legs[0]?.current_price_usd ?? 0)) / totalNotional
    : 0;

  const needs_emergency_close = minDistLiq < HARD_LIMITS.MIN_DISTANCE_TO_LIQ;
  const needs_reduce = !needs_emergency_close && minMargin < HARD_LIMITS.EMERGENCY_MARGIN_RATIO;

  let health_label: "OK" | "WARN" | "CRITICAL";
  if (needs_emergency_close) health_label = "CRITICAL";
  else if (needs_reduce) health_label = "WARN";
  else health_label = "OK";

  return {
    delta_net_pct,
    unrealized_pnl_usd: unrealized,
    realized_funding_pnl_usd: realized,
    min_margin_ratio: minMargin,
    min_distance_to_liq_pct: minDistLiq,
    needs_reduce,
    needs_emergency_close,
    health_label,
  };
}
