# okx-funding-harvester

> Adaptive delta-neutral funding rate strategy for OKX OnchainOS.
> Submission to OKX Agentic Trading Competition — Skill Quality Award.

## What it does

Scans funding rates on Hyperliquid and GMX across 6 whitelisted pairs (ETH, BTC, SOL, ARB, LINK, AVAX). Across 3 sub-strategies (Cash & Carry on Hyperliquid, Cash & Carry on GMX, cross-exchange Dual-Perp), it produces 18 ranked candidates by risk-adjusted score. Hybrid execution: the user confirms opening a position; the skill automatically defends it (re-hedge, reduce, emergency close) using deterministic triggers. Kill switch always available.

## Quick start

```bash
git clone https://github.com/RaYYeR220/okx-funding-harvester.git
cd okx-funding-harvester
npm install
npm run ci          # lint + tests, all green
```

Drive the skill locally (TypeScript dispatcher, no bun required):

```bash
npx tsx examples/cli.ts scan --use-fixtures tests/fixtures/scenario-1.json
npx tsx examples/cli.ts recommend --use-fixtures tests/fixtures/scenario-1.json
npx tsx examples/cli.ts open SOL S3_dual_perp --use-fixtures tests/fixtures/scenario-1.json --confirm
```

In production the AI agent calls the same logic through the `onchainos` CLI surface defined in `SKILL.md`:

```
onchainos funding-harvester scan
onchainos funding-harvester recommend
onchainos funding-harvester open <pair> <strategy>
```

## Strategy

Three sub-strategies (full formulas in `docs/strategy.md`):

- **S1 — Cash & Carry on Hyperliquid:** spot HL + short HL perp
- **S2 — Cash & Carry on GMX:** spot Arbitrum + short GMX perp
- **S3 — Dual-Perp:** long perp where funding is negative, short perp where funding is positive

The selector ranks all (pair × strategy) candidates by `score = annualized_EV / risk_proxy`, picks the highest, ties broken in favor of S3 (capital efficiency).

Data flow:

```
funding-scanner → strategy-selector → risk-gate → user confirm → open
                                                                  |
                                       position-health <----------+
                                                  |
                                       rebalance-advisor → re-hedge / emergency close (auto)
```

## Risk Management Summary

11 pre-trade gates (all must pass): pair-in-whitelist, min-EV, min-score, perp-volume, spot-volume, oracle-divergence, funding-freshness, ATR threshold, gas cap, position-size cap, no-active-position.

Auto-triggers during a position's life (no confirm):

| Trigger | Action |
|---------|--------|
| `distance_to_liq < 8%` | emergency close |
| `unrealized_loss > 5% of capital` | emergency close |
| EV negative 3 snapshots in a row | emergency close |
| `margin_ratio < 1.5×` | reduce position |
| `|delta_net| > 3%` | rebalance |

Full threat matrix and hard limits in `docs/risk-model.md`.

Custody: the skill does NOT hold keys. The user signs interactive transactions via OKX Agentic Wallet. Auto-actions go through session keys scoped to close/reduce of the active pair, TTL ≤ 7 days.

## Observability

Every command outputs JSON. Every decision (including `no_action`) is written to a structured log with `inputs` + `reasoning`. State and history live in `~/.okx-funding-harvester/state.json`. Format specs in `docs/observability.md`.

## Limitations & Roadmap

v1 explicitly does NOT include: parallel multi-asset positions, Drift/Jupiter/Solana perp integration, options, prediction markets, fully autonomous open without confirm, custom MEV-aware routing. Full out-of-scope list in `docs/roadmap.md`.

## How to evaluate

| Criterion | Where to look |
|-----------|---------------|
| Strategy completeness | `docs/strategy.md`, `_shared/strategy-selector.ts`, three implemented strategies, adaptive selector |
| Risk control framework | `docs/risk-model.md`, `HARD_LIMITS` in `_shared/types.ts`, `risk-gate.ts` (11 checks), `rebalance-advisor.ts`, kill switch |
| Execution reliability | TS helpers with unit tests, zod validation, idempotency via `client_order_id` + state lock, retry rules in `cli-wrapper.ts` |
| User safety | Hybrid execution (confirm on open), OKX wallet custody, `disarm`/`arm` flow, explicit out-of-scope |
| Observability | Structured JSON logs in every decision, `status`/`logs` commands, `examples/walkthrough.md` |

Run the 10-minute walkthrough: `examples/walkthrough.md`.

## License

MIT
