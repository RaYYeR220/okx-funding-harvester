# Changelog

## [1.0.0] — 2026-05-21

### Added
- Initial release for OKX Agentic Trading Competition (Skill Quality Award).
- `SKILL.md` with YAML frontmatter, command index, decision tree.
- TypeScript helpers in `_shared/`: cli-wrapper, state, funding-scanner, strategy-selector, position-sizer, position-health, rebalance-advisor, risk-gate.
- 8 unit test files + 1 end-to-end dry-run.
- `examples/cli.ts` dispatcher wiring the SKILL commands to the helpers.
- Workflow index covering scan / recommend / open / status / close / disarm / arm / auto-monitor.
- Documentation: strategy, risk-model, observability, roadmap.
- 10-minute evaluator walkthrough with fixture-driven demo.
- GitHub Actions CI: typecheck + tests on push/PR.
