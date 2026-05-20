# Workflow Index — okx-funding-harvester

This index lets the agent route a natural-language request to one of the canonical workflows below.

## W1: Discover opportunities

**Triggers:** "find funding", "scan funding rates", "what's the best carry trade now"
**Steps:**
1. Run `scan` command (see `SKILL.md` Command Index)
2. Present top 3 candidates with `expected_apr_net`, `risk_proxy`, `score`, and which strategy
3. Offer to run `recommend` for the single best

## W2: Open a position (hybrid: requires confirm)

**Triggers:** "open the best one", "do it", "execute SOL dual-perp", "enter the position"
**Steps:**
1. Run `recommend` to surface best candidate + gate results
2. If any gate fails — STOP, explain to user, suggest waiting
3. If all gates pass — display preview: legs, sizing, expected APR net, costs, risks
4. Ask explicit "Confirm? (yes/no)"
5. On yes — execute `open <pair> <strategy>`
6. On success — write state, log event, display receipts

## W3: Monitor an open position

**Triggers:** "what's my position", "status", "how's the harvester doing"
**Steps:**
1. Run `status` command
2. Display health label, realized funding PnL, unrealized PnL, ETA to target
3. If `health_label = WARN` or `CRITICAL` — surface prominently and explain what the agent is doing

## W4: Close (normal — requires confirm)

**Triggers:** "close the position", "exit the trade", "take profits"
**Steps:**
1. Show current PnL via `status`
2. Ask explicit "Confirm close? (yes/no)"
3. On yes — execute `close`
4. Display final PnL summary, log `position_closed`

## W5: Disarm (kill switch)

**Triggers:** "disarm", "kill switch", "stop the bot", "pause auto"
**Steps:**
1. Run `disarm`
2. Confirm to user: "Disarmed. Auto-rebalance and emergency-close are disabled. Position remains open; only you can close it now."

## W6: Re-arm

**Triggers:** "arm the harvester", "re-enable", "resume auto"
**Steps:**
1. Ask user to confirm with the exact phrase "I am arming the harvester"
2. Run `arm`
3. Confirm: "Armed. Protective auto-actions are now enabled."

## W7: Auto-monitor loop (background)

**Cadence:** every `RE_EVALUATION_SECONDS` (default 900s = 15min) while position open
**Steps (all logged):**
1. Read state. If not armed or no active position — exit.
2. Fetch fresh funding + price snapshots.
3. Compute `position-health`.
4. Append to `ev_window` (rolling last 3 snapshots).
5. Call `rebalance-advisor`.
6. Switch on action:
   - `no_action` — log and exit
   - `rebalance_delta` — execute auto-rebalance trade, log, alert user
   - `reduce_position` — execute auto-reduce, log, alert user
   - `emergency_close` — execute close on BOTH legs, log, prominently alert user
