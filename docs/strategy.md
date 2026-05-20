# Strategy Theory and Formulas

## Why funding rate harvesting

Perpetual futures (perps) have no expiry. To keep the perp price tethered to the spot/index price, exchanges use a **funding rate** — a periodic payment between longs and shorts:
- Positive funding → longs pay shorts. Shorting a perp earns funding.
- Negative funding → shorts pay longs. Longing a perp earns funding.

A delta-neutral strategy captures funding without taking directional risk by offsetting the perp position with an equal opposite position elsewhere.

## Three sub-strategies

Below `<asset>` is one of the whitelist pairs (ETH, BTC, SOL, ARB, LINK, AVAX). The skill selects the asset together with the strategy.

### S1 — Cash & Carry on Hyperliquid

Spot HL `<asset>` (long) + Short `<asset>`-perp on HL.
PnL: ±0 from price moves; +funding_HL when positive; −funding_HL when negative.
Capital: single chain, single wallet.

### S2 — Cash & Carry on GMX (Arbitrum)

Spot Arbitrum `<asset>` (long) + Short `<asset>`-perp on GMX v2.
Same PnL profile against funding_GMX.

### S3 — Dual-Perp (cross-exchange basis)

Long `<asset>`-perp on the venue with **negative** funding + Short `<asset>`-perp on the venue with **positive** funding.
PnL: ±0 from price moves; `|funding_short_venue − funding_long_venue|` netto.
Capital efficiency advantage: no spot leg needed, so a higher portion of capital earns funding.

## EV formula (net of costs)

For horizon `h` (hours):

```
EV(S, h) = expected_funding(h) − entry_cost − exit_cost − expected_slippage − basis_drift_pnl
```

Components:
- `expected_funding(h) = EMA(funding_rate_per_hour, window=24h) × h` per relevant leg
- `entry_cost = swap_fee + perp_open_fee + gas_usd`
- `exit_cost` analogous for closing
- `expected_slippage` from depth-of-book pre-trade simulation
- `basis_drift_pnl` (S3 only) modeled as `N(0, σ²×h)` where σ is historical basis volatility between HL and GMX mark prices

## Risk-adjusted score (funding-Sharpe-like)

```
score(S) = annualized_EV(S) / risk_proxy(S)

risk_proxy(S1, S2) = σ(funding) × √h
risk_proxy(S3)     = √(σ(funding_A)² + σ(funding_B)² + 2σ(basis)) × √h
```

Selector ranks by `score`. Tie-break favors S3 (capital efficiency).

> **v1 simplification:** the shipped `funding-scanner.ts` approximates `risk_proxy` with a monotonic heuristic (`abs(funding_apr) × 0.5 + ε`, plus a basis term for S3) rather than a fully estimated `σ(funding) × √h`. This preserves correct *ranking* between candidates while avoiding a historical-volatility data dependency in the MVP. Replacing the heuristic with realized funding volatility is a straightforward v2 upgrade and does not change the selector/gate interfaces.

## Entry thresholds

- `expected_apr_net ≥ MIN_EV_APR` (default 8% annualized)
- `score ≥ MIN_SCORE` (default 1.5)
- All 11 pre-trade gates pass (see `risk-model.md`)

## Lifecycle triggers (see `_shared/rebalance-advisor.ts`)

| Trigger | Threshold | Action | Confirm? |
|---------|-----------|--------|----------|
| `distance_to_liq < 8%` (any leg) | hard limit | emergency_close | no |
| `unrealized_pnl < −5% of capital` | hard | emergency_close | no |
| `EV < 0` for 3 consecutive snapshots | hard | emergency_close | no |
| `margin_ratio < 1.5×` maintenance | hard | reduce_position | no |
| `|delta_net| > 3%` of notional | hard | rebalance_delta | no |
| target APR reached OR horizon ≥ 14 days | soft | normal_close | yes |

## Hysteresis

- Strategy re-evaluation occurs no more often than every 15 min.
- A switch from current strategy to a new candidate requires `score_new > score_current × 1.2`.
- After closing, cooldown of 1 hour before re-entry (skipped on emergency close).

## Data sources

Primary: `onchainos` CLI per `SKILL.md` Command Index.

Open Question (resolve during implementation): if `onchainos` does not expose Hyperliquid funding or GMX position queries directly, helpers fall back to:
- Hyperliquid public REST: `https://api.hyperliquid.xyz/info` (funding history, mark)
- GMX subgraph / contract reads for funding factor
- ETH/BTC/SOL/etc spot via existing `onchainos market price`

Fallback decisions are logged in code with rationale.
