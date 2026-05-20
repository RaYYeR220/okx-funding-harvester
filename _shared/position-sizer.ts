import { HARD_LIMITS } from "./types";

export interface SizingInputs {
  capital_usd: number;
  target_drawdown_pct: number;
  max_loss_per_position_pct: number;
  mark_price_usd: number;
}

export interface SizingResult {
  position_usd: number;
  size_base: number;
  risk_per_trade_pct: number;
  clamped_by_hard_limit: boolean;
}

export function computePositionSize(i: SizingInputs): SizingResult {
  if (i.capital_usd <= 0) {
    return { position_usd: 0, size_base: 0, risk_per_trade_pct: 0, clamped_by_hard_limit: false };
  }
  const formula = i.target_drawdown_pct / Math.max(i.max_loss_per_position_pct, 1e-9);
  const risk_per_trade = Math.min(HARD_LIMITS.MAX_POSITION_PCT, formula);
  const clamped = formula > HARD_LIMITS.MAX_POSITION_PCT;
  const position_usd = i.capital_usd * risk_per_trade;
  const size_base = position_usd / Math.max(i.mark_price_usd, 1e-9);
  return { position_usd, size_base, risk_per_trade_pct: risk_per_trade, clamped_by_hard_limit: clamped };
}
