# Observability — JSON Output Schemas and Log Format

## Output convention

All CLI commands emit JSON — this is the v1 output format. A `--format text` human-readable mode is planned (roadmap); v1 always prints JSON.

## `scan` output

```json
{
  "ts": "2026-05-19T15:30:00Z",
  "candidates": [
    {
      "pair": "SOL",
      "strategy": "S3_dual_perp",
      "legs": [
        { "venue": "hyperliquid", "side": "long", "funding_apr": -0.18 },
        { "venue": "gmx", "side": "short", "funding_apr": 0.31 }
      ],
      "expected_apr_gross": 0.49,
      "expected_costs_apr": 0.04,
      "expected_apr_net": 0.45,
      "risk_proxy": 0.22,
      "score": 2.05,
      "gates_passed": true,
      "gate_details": { "spot_available": { "pass": true, "detail": "..." } }
    }
  ]
}
```

## `recommend` output

```json
{
  "recommendation": { "...": "one Candidate" },
  "gates": { "all_passed": true, "checks": { "...": "per-check pass/fail/detail" } },
  "reasoning": "Top opportunity: SOL Dual-Perp, ~45% APR net, score 2.05 (very strong); all 10 gates passed."
}
```

## `status` output

```json
{
  "ts": "2026-05-19T16:00:00Z",
  "armed": true,
  "active_position": {
    "id": "uuid-...",
    "pair": "SOL",
    "strategy": "S3_dual_perp",
    "opened_at": "2026-05-19T14:00:00Z",
    "duration_hours": 2,
    "legs": [ "PositionLeg[]" ],
    "totals": {
      "capital_at_risk_usd": 10000,
      "unrealized_pnl_usd": 0.42,
      "realized_funding_pnl_usd": 3.71,
      "annualized_realized_apr": 0.41,
      "elapsed_vs_target_pct": 0.06
    },
    "health": "OK"
  }
}
```

## Log Event format

Every decision (including no-action) writes a `LogEvent` to state history:

```json
{
  "ts": "2026-05-19T15:45:00Z",
  "event": "rebalance_check",
  "decision": "no_action",
  "inputs": {
    "delta_net_pct": 0.012,
    "margin_ratio": 3.2,
    "ev_remaining_apr": 0.43
  },
  "reasoning": "delta_net_pct (1.2%) < threshold (3%); margin healthy; EV still positive — no action"
}
```

Standard `event` values: `scan`, `recommend`, `gate_failed`, `position_opened`, `rebalance_check`, `rebalance_executed`, `reduce_executed`, `emergency_close`, `position_closed`, `disarmed`, `armed`.

## State file (`~/.okx-funding-harvester/state.json`)

```json
{
  "armed": true,
  "active_position": null,
  "history": [],
  "last_close_at": null
}
```

`active_position` is either `null` or an `ActivePosition`. History is capped at 100 most-recent entries.

## What evaluators see

Run `npx tsx examples/cli.ts scan --use-fixtures tests/fixtures/scenario-1.json` then `logs --last 20` — every meaningful skill action appears as a JSON log entry with `inputs` and `reasoning` fields. This trace is the audit surface.
