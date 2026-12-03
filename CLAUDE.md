# CLAUDE.md — EveryNest Multi-Agent Entrypoint

> Pointer file for Claude Code and peer AI agents. Do not duplicate rules here.

1. **Product, Architecture, Database & Security Rules (Canonical):** Read [`AGENTS.md`](./AGENTS.md) and [`docs/DECISIONS.md`](./docs/DECISIONS.md) before modifying code, schema, RLS policies, or checkout/payment logic.
2. **Current Checkout & Payment Model:** Guest-only checkout (no customer accounts), Cash on Delivery by default, plus optional Easypaisa and JazzCash hosted payments (`supabase/migrations/20261204000000_easypaisa_jazzcash_payments.sql` and [`docs/PAYMENTS.md`](./docs/PAYMENTS.md)).
3. **Optional GSD Workflow & Model Adapter:** For GSD structured planning/execution workflows, follow [`PROJECT_RULES.md`](./PROJECT_RULES.md) and [`adapters/CLAUDE.md`](./adapters/CLAUDE.md). Note that routine bugfixes and maintenance tasks governed by `AGENTS.md` do not require initializing `.gsd/SPEC.md`.
4. **Windows / Shell Discipline:** Run one command per shell invocation (avoid `&&` or `||` in Windows PowerShell 5.1).
