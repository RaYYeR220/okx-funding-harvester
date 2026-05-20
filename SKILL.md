---
name: okx-funding-harvester
description: Use this skill when the user asks about funding rate arbitrage, delta-neutral strategies, cash-and-carry trades, or basis trades between Hyperliquid and GMX perpetuals. Triggers: "find funding opportunities", "what's the best funding rate", "open a delta-neutral position", "carry trade on ETH/BTC/SOL", "scan perp funding", "monitor my funding position", "close my carry trade", "disarm the harvester". Operates on whitelist ETH/BTC/SOL/ARB/LINK/AVAX. Hybrid execution: user confirms opening, auto on protective re-hedge and emergency close. Includes 11-point pre-trade safety gate and a kill-switch. Skill is NOT for memecoin sniping, LP management, options, or prediction markets — route those elsewhere.
license: MIT
metadata:
  author: okx-funding-harvester contributors
  version: 1.0.0
  homepage: https://github.com/RaYYeR220/okx-funding-harvester
---

# okx-funding-harvester — Skill

## When to use

User intent matching:
- Funding rate scanning / discovery
- Cash & Carry on Hyperliquid (S1) or GMX (S2)
- Cross-exchange Dual-Perp basis trade (S3)
- Monitoring an open delta-neutral position
- Closing a position (normal or emergency)
- Disarm/arm kill switch

## When NOT to use (route away)

- Memecoin sniping → `okx-dex-trenches`
- LP / concentrated liquidity → out of scope
- Prediction markets / Polymarket → `okx-dapp-discovery`
- Spot-only trading without delta hedge → `okx-dex-swap`

## Prerequisites (preflight)

Before ANY action that touches user funds, the agent MUST:
1. Read this SKILL.md fully (you are doing this now).
2. Read state via `npx tsx examples/cli.ts status` (or read `~/.okx-funding-harvester/state.json`).
3. Verify `armed = true`. If `armed = false`, REFUSE all open/close/rebalance actions and tell the user to run `arm`.

## Runtime note

Helper scripts are TypeScript, executed with `npx tsx` (this environment has no `bun`). Wherever a helper is invoked below, the form is `npx tsx <path> ...`. All commands emit JSON (the v1 output format). A `--format text` human-readable mode is on the roadmap; v1 always prints JSON.

## Command Index

The skill exposes the following user-facing commands (each delegates to helper scripts under `_shared/`, wired through `examples/cli.ts`):

### `scan`
Purpose: list all 18 candidates (6 pairs × 3 strategies) ranked by risk-adjusted score.
Helper path: `_shared/funding-scanner.ts` (compute) + `_shared/strategy-selector.ts` (rank).
Data sources: `onchainos market price --pair <p>` for each pair, plus venue-specific funding-rate fetches (see `docs/strategy.md` for the fallback API list).
Output: JSON `{ ts, candidates: Candidate[] }` (schema in `_shared/types.ts`).

### `recommend`
Purpose: pick the single best opportunity using `selectBest()` and `runRiskGate()`, return it with reasoning.
Helper path: `_shared/strategy-selector.ts` + `_shared/risk-gate.ts`.
Output: JSON `{ recommendation, gates: { all_passed, checks }, reasoning }`.
If `gates.all_passed = false`, do NOT propose opening — explain which check failed.

### `open <pair> <strategy>`
Purpose: open the chosen position. ALWAYS asks the user for explicit confirm before submitting any transactions.
Pre-step: re-run `risk-gate.ts` immediately (snapshots may have aged).
Execution: invoke `onchainos` CLI for each leg with `--format json`:
- S1: `onchainos dex-swap --buy <pair> --venue hyperliquid-spot ...` then `onchainos defi-invest --short <pair>-perp --venue hyperliquid ...`
- S2: analogous via Arbitrum / GMX
- S3: two perp opens, one long one short, on opposite venues
After both legs confirm: write `active_position` to state, emit `position_opened` log event.

### `status`
Purpose: snapshot current position health.
Helper path: `_shared/position-health.ts` over legs read from state.
Output: JSON per `docs/observability.md`.

### `close`
Purpose: close active position. Requires user confirm UNLESS the advisor returned `emergency_close` (auto-flow).
Execution: reverse-swap each leg; mark `last_close_at` in state; clear `active_position`; emit `position_closed` log event.

### `logs [--last N]`
Purpose: print last N events (default 20) from state history.

### `disarm`
Effect: write `armed=false` to state. All auto-triggers (rebalance, emergency close) MUST refuse to fire while disarmed.

### `arm`
Effect: write `armed=true`. Requires explicit user input "I am arming the harvester" to prevent accidental re-enable.

## Decision Tree (for the agent)

1. User asks about funding rates → run `scan`, present top 3 candidates with explanation.
2. User wants to act → run `recommend` to surface the single best, including gate results.
3. If all gates pass and user says "do it" → run `open` with explicit confirm.
4. While position open → periodically (every 15 min, `RE_EVALUATION_SECONDS`) call `_shared/rebalance-advisor.ts` over latest health + EV window.
5. If advisor returns `emergency_close` → execute close WITHOUT confirm, alert user.
6. If advisor returns `rebalance_delta` or `reduce_position` → execute auto, alert user.
7. If advisor returns `no_action` → continue monitoring.

## Error Handling

- onchainos CLI returns non-zero / malformed → see `_shared/cli-wrapper.ts` retry rules. Read-ops retry 3×; write-ops do NOT retry.
- Lock unavailable → another instance is running. ABORT, do not duplicate operations.
- State file corrupted → REFUSE all actions, tell user to inspect `~/.okx-funding-harvester/state.json`.
- Disarmed state → refuse all open/rebalance/close-auto actions.

## Output Format Rules

- All command outputs use JSON by default (`--format json`).
- After every action, print the executed onchainos CLI command on a separate line for audit.
- Every decision MUST be logged via `state.appendEvent({ ts, event, decision, inputs, reasoning })`.

## Safety Guarantees

- The skill does NOT hold private keys.
- The skill does NOT initiate any transaction without one of: explicit user confirm (open/normal close), or a triggered protective rule with documented threshold (re-hedge/emergency close).
- The skill RESPECTS the kill switch at all times.

## Reference Documents

- `docs/strategy.md` — full formulas
- `docs/risk-model.md` — threat model
- `docs/observability.md` — log/JSON formats
- `examples/walkthrough.md` — evaluator-facing demo
