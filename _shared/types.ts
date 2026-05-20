import { z } from "zod";

export const HARD_LIMITS = {
  MAX_POSITION_PCT: 0.25,
  MAX_LEVERAGE: 3,
  MIN_DISTANCE_TO_LIQ: 0.08,
  MAX_SLIPPAGE_BPS: 30,
  MAX_GAS_PCT: 0.005,
  MIN_PERP_VOLUME_24H_USD: 10_000_000,
  MIN_SPOT_VOLUME_24H_USD: 5_000_000,
  MIN_ORACLE_AGREEMENT: 0.98,
  MIN_EV_APR: 0.08,
  MIN_SCORE: 1.5,
  REBALANCE_DELTA_THRESHOLD: 0.03,
  EMERGENCY_MARGIN_RATIO: 1.5,
  COOLDOWN_SECONDS: 3600,
  RE_EVALUATION_SECONDS: 900,
  HYSTERESIS_MULTIPLIER: 1.2,
} as const;

export const ALLOWED_PAIRS = ["ETH", "BTC", "SOL", "ARB", "LINK", "AVAX"] as const;
export type Pair = (typeof ALLOWED_PAIRS)[number];

export const STRATEGIES = ["S1_cnc_hl", "S2_cnc_gmx", "S3_dual_perp"] as const;
export type Strategy = (typeof STRATEGIES)[number];

export const VENUES = ["hyperliquid", "gmx"] as const;
export type Venue = (typeof VENUES)[number];

export type Side = "long" | "short";

export const FundingSnapshotSchema = z.object({
  venue: z.enum(VENUES),
  pair: z.enum(ALLOWED_PAIRS),
  funding_rate_per_hour: z.number(),
  funding_apr_estimate: z.number(),
  mark_price_usd: z.number().positive(),
  volume_24h_usd: z.number().nonnegative(),
  ts: z.string().datetime(),
});
export type FundingSnapshot = z.infer<typeof FundingSnapshotSchema>;

export const SpotMarketSchema = z.object({
  venue: z.enum(["hyperliquid", "arbitrum"]),
  pair: z.enum(ALLOWED_PAIRS),
  price_usd: z.number().positive(),
  volume_24h_usd: z.number().nonnegative(),
  available: z.boolean(),
});
export type SpotMarket = z.infer<typeof SpotMarketSchema>;

export const PositionLegSchema = z.object({
  venue: z.enum(VENUES),
  pair: z.enum(ALLOWED_PAIRS),
  side: z.enum(["long", "short"]),
  size_base: z.number().positive(),
  notional_usd: z.number().positive(),
  entry_price_usd: z.number().positive(),
  current_price_usd: z.number().positive(),
  margin_ratio: z.number().positive(),
  distance_to_liq_pct: z.number(),
  client_order_id: z.string(),
  realized_funding_pnl_usd: z.number(),
});
export type PositionLeg = z.infer<typeof PositionLegSchema>;

export interface Candidate {
  pair: Pair;
  strategy: Strategy;
  legs: Array<{ venue: Venue; side: Side; funding_apr: number }>;
  expected_apr_gross: number;
  expected_costs_apr: number;
  expected_apr_net: number;
  risk_proxy: number;
  score: number;
  gates_passed: boolean;
  gate_details: Record<string, { pass: boolean; detail: string }>;
}

export interface ActivePosition {
  id: string;
  pair: Pair;
  strategy: Strategy;
  opened_at: string;
  legs: PositionLeg[];
  expected_apr_at_open: number;
  target_apr: number;
  target_horizon_hours: number;
}

export interface LogEvent {
  ts: string;
  event: string;
  decision: string;
  inputs: Record<string, unknown>;
  reasoning: string;
}

export type Result<T, E = Error> =
  | { ok: true; value: T }
  | { ok: false; error: E };

export function ok<T>(value: T): Result<T> { return { ok: true, value }; }
export function err<E = Error>(error: E): Result<never, E> { return { ok: false, error: error as E }; }
