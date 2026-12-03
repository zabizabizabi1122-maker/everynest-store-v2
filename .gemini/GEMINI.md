# EveryNest & GSD Rules — Gemini / Antigravity Entrypoint

## Canonical Sources (Read Order)

1. **Product, Stack, Security & Database Rules:** [`AGENTS.md`](../AGENTS.md) and [`docs/DECISIONS.md`](../docs/DECISIONS.md) are the canonical specification for EveryNest (Next.js App Router, TypeScript strict, Tailwind CSS v4, Supabase PostgreSQL + RLS, integer-paisa PKR money, guest-only checkout, admin-only `/login`, and Easypaisa/JazzCash payments in [`docs/PAYMENTS.md`](../docs/PAYMENTS.md)).
2. **GSD Workflow Rules:** [`PROJECT_RULES.md`](../PROJECT_RULES.md) governs optional GSD slash-command workflows (`/map`, `/plan`, `/execute`, `/verify`, `/pause`, `/resume`).
   - **Important:** The GSD `.gsd/SPEC.md` Planning Lock applies **only** when executing a formal GSD milestone/phase workflow. Routine maintenance, bugfixing, testing, and configuration tasks follow `AGENTS.md` and `docs/DECISIONS.md` directly and are **not** blocked when `.gsd/SPEC.md` is absent.
3. **Optional Gemini Adapter:** See [`adapters/GEMINI.md`](../adapters/GEMINI.md).

## Shared Multi-Agent Guardrails

- **Context hygiene:** Search before reading; use `StartLine`/`EndLine` on large files like `AGENTS.md` rather than loading entire >200-line files unnecessarily.
- **Database safety:** Never run `db reset` or unapproved migrations against production. Preview remote migrations with `npm run db:push:dry` and verify the linked project (`zabi-store-dev` vs production) first.
- **Shell discipline:** Use one command per invocation (do not chain with `&&` or `||` in PowerShell 5.1).
- **Verification before done:** Capture real `npm run typecheck`, `npm run lint`, `npm test`, and `npm run build` outputs after your final edit.

*Canonical app rules: [AGENTS.md](../AGENTS.md) | Workflow rules: [PROJECT_RULES.md](../PROJECT_RULES.md)*
