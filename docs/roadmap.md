# Roadmap

## v1 (this submission)

See README and `docs/strategy.md`.

## v2 candidates (not in v1)

- **Multi-asset diversification:** parallel positions across whitelist pairs with capital splitting and correlation-aware sizing.
- **Drift / Jupiter integration:** Solana perp DEXes for additional cross-venue spread opportunities.
- **Backtester:** replay 30/90/180-day funding history to validate parameter choices.
- **Web dashboard:** real-time visualization (Next.js + tRPC).
- **Slack / Telegram alerts:** push notifications on emergency_close and target-reached events.
- **Funding-rate forecasting:** lightweight time-series model (e.g., AR(2) on rolling 30-day funding) to bias entry timing.
- **MEV-aware swap routing:** for spot leg of C&C.

## Explicit non-goals (will never be in this skill)

- Memecoin sniping
- LP position management
- Options strategies
- CEX trading (the skill is on-chain by design)
- Custody of user keys
