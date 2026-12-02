# 0007. 无保质期物品的原位补货与流水撤销机制

> **状态**：已采纳（部分替代 [ADR-0002](./0002-eliminate-restock-and-enable-consumption-revocation.md)）

## 背景与问题

[ADR-0002](./0002-eliminate-restock-and-enable-consumption-revocation.md) 为防止效期批次混淆全面取消了补货。但在实际家庭管理中，五金工具、日用耗材、垃圾袋等**无保质期物品**（未设定过期日期 `expiryDate` 且未设定开封后保质期 `paoDays`）并不存在批次污染问题；每次补充少量消耗品都走「录入新批次」，会在列表中制造大量同名重复条目并提高误操作维护成本。

## 决策

1. **按效期属性分流补货策略（`src/lib/stockPolicy.ts`）**：
   - **无保质期物品**（`!expiryDate && !paoDays`）：允许通过 `canRestock` 进行原位**补货 (Restock)**，在同一条物品记录上累加数量并记入 `RESTOCK` 流水；即使当前余量已归零（`DEPLETED`），补货后也自动恢复为在库（`ACTIVE`）。
   - **设有效期或 PAO 的物品**：继续严格执行 [ADR-0002](./0002-eliminate-restock-and-enable-consumption-revocation.md)，新购入必须走**入库 (Inbound)** 建立独立效期批次，禁止原位补货。
2. **统一通过库存台账与幂等保护执行（`src/lib/ledger.ts`、`src/lib/stockActions.ts`）**：
   - 补货写操作经由 `restock()` 在单次 D1 `batch` 中完成数量累加、由余量派生 `status` 与写流水，并沿用 [ADR-0006](./0006-client-idempotency-and-weak-network-resilience.md) 的 `logId` 幂等槽位防止弱网重放超加。
3. **补货流水的可撤销性（`canRevokeLog`）**：
   - `CONSUME`、`DISCARD` 与 `RESTOCK` 一并纳入**撤销 (Undo / Revoke)** 支持范围：撤销 `RESTOCK` 会扣减对应数量并重新由余量派生在库/耗尽状态（若当前余量已不足以回退则拒绝撤销）。

## 影响与效果

- 既保留效期敏感物品的批次隔离，又让日常耐用品与耗材的补充操作回归简洁直觉。
- 资格判定集中在 `canRestock` 与 `canRevokeLog`，前后端交互与台账规则始终同源。
