import { HARD_LIMITS, ALLOWED_PAIRS, type Candidate } from "./types";

export interface RiskGateInputs {
  candidate: Candidate;
  hl_perp_volume_24h: number;
  gmx_perp_volume_24h: number;
  hl_spot_volume_24h: number;
  gmx_spot_volume_24h: number;
  hl_price: number;
  gmx_price: number;
  okx_cex_price: number;
  atr_7d_pct: number;
  atr_threshold_pct: number;
  arbitrum_gas_usd: number;
  position_usd: number;
  capital_usd: number;
  existing_active_position: boolean;
  ts_now: string;
  funding_ts: string;
}

export interface RiskGateResult {
  all_passed: boolean;
  checks: Record<string, { pass: boolean; detail: string }>;
}

export function runRiskGate(i: RiskGateInputs): RiskGateResult {
  const checks: RiskGateResult["checks"] = {};

  // 1. Pair whitelist
  checks["pair_in_whitelist"] = {
    pass: (ALLOWED_PAIRS as readonly string[]).includes(i.candidate.pair),
    detail: `pair=${i.candidate.pair} whitelist=${ALLOWED_PAIRS.join(",")}`,
  };

  // 2. Minimum expected value (net APR)
  checks["min_ev"] = {
    pass: i.candidate.expected_apr_net >= HARD_LIMITS.MIN_EV_APR,
    detail: `net_apr=${i.candidate.expected_apr_net.toFixed(3)} min=${HARD_LIMITS.MIN_EV_APR}`,
  };

  // 3. Minimum score
  checks["min_score"] = {
    pass: i.candidate.score >= HARD_LIMITS.MIN_SCORE,
    detail: `score=${i.candidate.score.toFixed(2)} min=${HARD_LIMITS.MIN_SCORE}`,
  };

  // 4. Perpetual volume (both legs must meet threshold)
  checks["perp_volume"] = {
    pass:
      i.hl_perp_volume_24h >= HARD_LIMITS.MIN_PERP_VOLUME_24H_USD &&
      i.gmx_perp_volume_24h >= HARD_LIMITS.MIN_PERP_VOLUME_24H_USD,
    detail: `hl=${i.hl_perp_volume_24h} gmx=${i.gmx_perp_volume_24h} min=${HARD_LIMITS.MIN_PERP_VOLUME_24H_USD}`,
  };

  // 5. Spot volume — only required for C&C strategies (S1_cnc_hl, S2_cnc_gmx)
  const needsSpot =
    i.candidate.strategy === "S1_cnc_hl" || i.candidate.strategy === "S2_cnc_gmx";
  const spotVol =
    i.candidate.strategy === "S1_cnc_hl" ? i.hl_spot_volume_24h : i.gmx_spot_volume_24h;
  checks["spot_volume"] = {
    pass: !needsSpot || spotVol >= HARD_LIMITS.MIN_SPOT_VOLUME_24H_USD,
    detail: needsSpot
      ? `spot_vol=${spotVol} min=${HARD_LIMITS.MIN_SPOT_VOLUME_24H_USD}`
      : "not applicable (S3)",
  };

  // 6. Oracle divergence — max deviation from mean across all three prices must be < 2%
  const meanPrice = (i.hl_price + i.gmx_price + i.okx_cex_price) / 3;
  const maxDeviation =
    Math.max(
      Math.abs(i.hl_price - meanPrice),
      Math.abs(i.gmx_price - meanPrice),
      Math.abs(i.okx_cex_price - meanPrice),
    ) / meanPrice;
  checks["oracle_divergence"] = {
    pass: maxDeviation < 1 - HARD_LIMITS.MIN_ORACLE_AGREEMENT,
    detail: `max_deviation=${(maxDeviation * 100).toFixed(3)}% allowed<${((1 - HARD_LIMITS.MIN_ORACLE_AGREEMENT) * 100).toFixed(1)}%`,
  };

  // 7. Funding freshness — snapshot must be ≤ 60 seconds old
  const ageSec = (Date.parse(i.ts_now) - Date.parse(i.funding_ts)) / 1000;
  checks["funding_fresh"] = {
    pass: ageSec <= 60,
    detail: `age_sec=${ageSec.toFixed(0)} max=60`,
  };

  // 8. ATR threshold — volatility must be below the configured threshold
  checks["atr_threshold"] = {
    pass: i.atr_7d_pct < i.atr_threshold_pct,
    detail: `atr=${(i.atr_7d_pct * 100).toFixed(2)}% threshold=${(i.atr_threshold_pct * 100).toFixed(2)}%`,
  };

  // 9. Gas cap — gas cost must not exceed MAX_GAS_PCT of position size
  const gasPct = i.arbitrum_gas_usd / Math.max(i.position_usd, 1);
  checks["gas_cap"] = {
    pass: gasPct <= HARD_LIMITS.MAX_GAS_PCT,
    detail: `gas_pct=${(gasPct * 100).toFixed(3)}% max=${(HARD_LIMITS.MAX_GAS_PCT * 100).toFixed(2)}%`,
  };

  // 10. Position size cap — position must not exceed MAX_POSITION_PCT of capital
  const positionPct = i.position_usd / Math.max(i.capital_usd, 1);
  checks["position_size"] = {
    pass: positionPct <= HARD_LIMITS.MAX_POSITION_PCT,
    detail: `position_pct=${(positionPct * 100).toFixed(1)}% max=${(HARD_LIMITS.MAX_POSITION_PCT * 100).toFixed(0)}%`,
  };

  // 11. No active position — must not already have an open trade
  checks["no_active_position"] = {
    pass: !i.existing_active_position,
    detail: i.existing_active_position
      ? "already have active position"
      : "no active position",
  };

  const all_passed = Object.values(checks).every((c) => c.pass);
  return { all_passed, checks };
}
