# Coding Standards (Review Guide)

This document captures judgement-call standards for code review. Deterministic checks (`typecheck`, ESLint import/fetch rules, Prettier, API route contract tests, Vitest suite) are enforced by tooling; focus review attention on the architectural and domain judgement calls below.

## 1. Domain Vocabulary & Docs Sync

- Match the canonical domain terms defined in [`CONTEXT.md`](CONTEXT.md) across symbols, error messages, UI labels, and test descriptions (use 物品, 入库, 补货, 消耗, 丢弃, 开封后保质期 / PAO, 实际有效截止日, 开封标记, 撤销, 余量, 移位, 盘点调整, 库存台账, 临期预警, 效期政策, 家庭门禁, 操作成员).
- Update [`CONTEXT.md`](CONTEXT.md) or add/supersede a record under [`docs/adr/`](docs/adr/) in the same change whenever domain terminology, status transitions, or architecture-level decisions shift.

## 2. Single-Authority Domain Seams

- Route every 物品 lifecycle mutation, derived status transition (`quantity <= 0 ? 'DEPLETED' : 'ACTIVE'`), stock log write, and post-commit image cleanup through [`src/lib/ledger.ts`](src/lib/ledger.ts); keep HTTP handlers as thin adapters delegating to domain modules.
- Reuse the canonical policy and lifecycle modules rather than duplicating rules in pages or helpers:
  - Stock eligibility and undo rules: [`src/lib/stockPolicy.ts`](src/lib/stockPolicy.ts) (`canRestock`, `canRevokeLog`)
  - Expiry evaluation and effective dates: [`src/lib/expiry.ts`](src/lib/expiry.ts) (`calculateEffectiveExpiry`, alert thresholds)
  - Location paths, tree building, and subtree expansion: [`src/lib/locationHierarchy.ts`](src/lib/locationHierarchy.ts) & [`src/lib/locations.ts`](src/lib/locations.ts)
  - Image upload/serve/purge policy: [`src/lib/images.ts`](src/lib/images.ts)
  - Auth, gate, and sanitized member lookups: [`src/lib/gate.ts`](src/lib/gate.ts), [`src/lib/auth.ts`](src/lib/auth.ts), [`src/lib/authFlow.ts`](src/lib/authFlow.ts)
- Keep raw `pin` fields private inside auth verification internals; callers and API responses consume only sanitized `User` or `PublicUser` shapes.

## 3. Weak-Network & Idempotency Invariants (ADR-0006)

- Preserve user form drafts, uploaded photo URLs, and idempotency keys across failed or timed-out mutations; rotate client idempotency keys (`pendingLogIds`) strictly after confirmed success.
- Release uploading mutexes and submitting/loading flags in `finally` blocks so transient failures always restore UI interactivity.

## 4. Test Surface & Compatibility Discipline

- Prefer testing through module interfaces in Vitest (`workers` project against real Miniflare D1/R2 for server modules, `dom` project for client state/invariants) asserting observable outcomes over internal call details.
- Preserve compatibility with minimal `{ ok, json }` fetch test stubs inside shared client transport helpers unless intentionally migrating all test harnesses together.
