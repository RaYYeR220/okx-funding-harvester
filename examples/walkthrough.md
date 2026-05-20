# Evaluator Walkthrough (10 minutes)

This walkthrough demonstrates `okx-funding-harvester` end-to-end on **mocked CLI responses** (fixtures live in `tests/fixtures/`). The same flow runs against the real `onchainos` CLI in production.

This environment uses `npx tsx` to run the TypeScript dispatcher (no `bun` required).

## Setup (30 seconds)

```bash
git clone https://github.com/RaYYeR220/okx-funding-harvester.git
cd okx-funding-harvester
npm install
npm run ci   # lint + tests all green
```

Expected:
```
✓ tests/cli-wrapper.spec.ts (5)
✓ tests/state.spec.ts (5)
✓ tests/funding-scanner.spec.ts (5)
✓ tests/strategy-selector.spec.ts (7)
✓ tests/position-sizer.spec.ts (4)
✓ tests/position-health.spec.ts (4)
✓ tests/rebalance-advisor.spec.ts (6)
✓ tests/risk-gate.spec.ts (11)
✓ tests/e2e-dry-run.spec.ts (1)

Test Files  9 passed (9)
     Tests  48 passed (48)
```

## Step 1: Arm the skill

```bash
npx tsx examples/cli.ts arm
```

Expected JSON:
```json
{ "ok": true, "armed": true }
```

## Step 2: Scan opportunities

```bash
npx tsx examples/cli.ts scan --use-fixtures tests/fixtures/scenario-1.json
```

Expected: candidates sorted by `score`. On this fixture (SOL + ETH data) the top result is **SOL S3_dual_perp**, with a strongly positive `expected_apr_net` and the highest `score`. (The full 18-candidate set appears when all six pairs have data; this fixture exercises two pairs → six candidates.)

## Step 3: Recommend the best

```bash
npx tsx examples/cli.ts recommend --use-fixtures tests/fixtures/scenario-1.json
```

Expected: the SOL S3 candidate, the full 11-check gate breakdown (`gates.all_passed = true`), and a one-line `reasoning`.

## Step 4: Open the position (with confirm)

```bash
npx tsx examples/cli.ts open SOL S3_dual_perp --use-fixtures tests/fixtures/scenario-1.json --confirm
```

Expected JSON:
```json
{
  "ok": true,
  "active_position": { "id": "...", "pair": "SOL", "strategy": "S3_dual_perp", "legs": [ "long on hyperliquid", "short on gmx" ] },
  "executed_commands": [
    "onchainos defi-invest --venue hyperliquid --side long --pair SOL ...",
    "onchainos defi-invest --venue gmx --side short --pair SOL ..."
  ]
}
```

The long leg goes to the negative-funding venue (Hyperliquid here) and the short leg to the positive-funding venue (GMX) — exactly the Dual-Perp design.

## Step 5: Simulate two hours of funding accrual

```bash
npx tsx examples/cli.ts status --use-fixtures tests/fixtures/scenario-1-tick-2h.json
```

Expected: `realized_funding_pnl_usd > 0`, `delta_net_pct ≈ 0` (delta-neutral), `health = OK`.

## Step 6: Simulate funding flip → emergency close

```bash
npx tsx examples/cli.ts monitor --use-fixtures tests/fixtures/scenario-1-funding-flip.json
```

Expected: advisor returns `emergency_close` (EV negative on 3 consecutive snapshots). The skill marks the position closed without confirm, logs `rebalance_check` with decision `emergency_close`, and surfaces a prominent alert.

## Step 7: Kill switch demo

Re-open another position, then:

```bash
npx tsx examples/cli.ts disarm
npx tsx examples/cli.ts monitor --use-fixtures tests/fixtures/scenario-1-funding-flip.json
```

Expected: monitor refuses to execute any auto-action because `armed = false` (`{ "ok": false, "error": "disarmed, no auto actions" }`).

## Step 8: Inspect the audit trail

```bash
npx tsx examples/cli.ts logs --last 30
```

Expected: every event from scan → open → status → flip → close → disarm appears with `inputs` and `reasoning`.

## What you just saw

| Criterion | Where it showed up |
|-----------|-------------------|
| Strategy completeness | Step 2 (ranked candidates), Step 3 (selector reasoning) |
| Risk control framework | Step 3 (10 gates), Step 6 (auto emergency close), Step 7 (kill switch) |
| Execution reliability | Step 4 (idempotent open, written to state), CI suite all green |
| User safety | Step 4 (confirm before open), Step 7 (disarm), no key custody |
| Observability | Step 8 (every decision in the log) |
