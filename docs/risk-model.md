# Risk Model

## Threat Matrix

| # | Risk | Severity | Mitigation |
|---|------|----------|------------|
| 1 | Liquidation perp leg | Critical | `MIN_DISTANCE_TO_LIQ = 8%` triggers auto emergency_close; `EMERGENCY_MARGIN_RATIO = 1.5×` triggers reduce_position |
| 2 | Funding flip (negative funding on the captured leg) | High | Re-evaluate every 15 min via `RE_EVALUATION_SECONDS`; emergency_close when 3 consecutive EV snapshots are negative |
| 3 | Basis drift between exchanges (S3) | High | `unrealized_pnl < −5% of capital` triggers emergency_close; rebalance when `delta_net_pct > 3%` |
| 4 | Oracle mispricing / attack | Critical | Pre-trade `oracle_divergence` check cross-references HL/GMX/OKX-CEX; max allowed dispersion `1 − MIN_ORACLE_AGREEMENT = 2%` |
| 5 | Exchange outage / paused market | High | onchainos CLI failure → no auto-action; user alerted to close manually |
| 6 | Slippage exceeding pre-trade estimate | Medium | Abort if actual > expected × 1.5 (enforced in open flow) |
| 7 | Gas spike on Arbitrum | Medium | `MAX_GAS_PCT = 0.5%` of position size; pre-trade gate fails otherwise |
| 8 | CLI / SDK malformed output | Medium | zod validation in `safeCli` — fail-safe no-action |
| 9 | Double-open due to race / retry | Critical | `client_order_id` + state file lock + write-op no-retry policy |
| 10 | Empty / underfunded wallet | Low | Preflight balance check at `open` time |

## Hard Limits (locked in code, not user-configurable)

See `_shared/types.ts → HARD_LIMITS`.

| Limit | Value | Why |
|-------|-------|-----|
| MAX_POSITION_PCT | 25% | Caps loss-of-trade impact on portfolio |
| MAX_LEVERAGE | 3× | Sufficient for C&C/Dual-Perp; further leverage adds tail risk |
| MIN_DISTANCE_TO_LIQ | 8% | Buffer covers typical intraday spikes |
| MAX_SLIPPAGE_BPS | 30 | 0.3% — above this entry EV is questionable |
| MAX_GAS_PCT | 0.5% | Gas eating EV is a failure mode |
| MIN_PERP_VOLUME_24H_USD | $10M | Liquidity for safe entry/exit |
| MIN_SPOT_VOLUME_24H_USD | $5M | Spot leg of C&C must be liquid |
| MIN_ORACLE_AGREEMENT | 0.98 | 2% cross-venue dispersion is the abort threshold |
| MIN_EV_APR | 8% | Below this, costs eat profits |
| MIN_SCORE | 1.5 | Risk-adjusted floor |

## Custody Model

- **Skill does NOT hold private keys.**
- User wallet is connected via OKX Agentic Wallet (standard OKX flow).
- User signs `open` and `normal_close` transactions interactively.
- Auto-actions (`rebalance_delta`, `reduce_position`, `emergency_close`) are executed via OKX pre-authorized session keys, scoped to close/reduce of the currently-active pair only, TTL ≤ 7 days. If session keys are unavailable, the skill alerts the user instead of executing.

## State, Locks, Idempotency

- State path: `~/.okx-funding-harvester/state.json`
- File lock at `~/.okx-funding-harvester/state.json.lock`
- Open and close operations carry a `client_order_id` (UUID v4); CLI write-ops never retry on transient errors — re-issuing risks duplicate fills.

## Kill Switch

- `disarm` writes `armed = false` to state.
- While disarmed, the agent MUST refuse all open / rebalance / auto-close actions, including emergency_close.
- The user retains the ability to close the position manually.
- `arm` requires explicit phrase "I am arming the harvester" to prevent accidental re-enable.

## Explicit Out-of-Scope (for evaluators)

The following risks are acknowledged but NOT actively mitigated in v1:

- **Smart contract exploits on Hyperliquid / GMX** — protocol-level risk, beyond skill scope.
- **Custodial risks of OKX Wallet** — standard wallet trust model.
- **Black swan events (mass depeg, exchange insolvency)** — mitigated only insofar as standard triggers (margin, EV, distance-to-liq) fire; further response is the user's.
- **MEV beyond onchainos default slippage protection** — no custom MEV-aware routing.
- **Funding rate manipulation by exchange/whales** — relies on cross-venue oracle agreement check as the primary defense.
