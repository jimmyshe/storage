import { Item } from '@/types';
import { requestJson } from './transport';
import { generateClientEntityId } from './utils';

/**
 * 库存动作（客户端 seam）
 *
 * 消耗 / 丢弃 / 补货 / 撤销 / 开封标记的唯一客户端入口：统一超时保护、统一错误消息、
 * 统一幂等键管理 (ADR-0006)。页面只表达意图，不再各自拼 fetch 协议。
 */

export interface DeductActionOptions {
  itemId: string;
  quantity: number;
  reason?: string;
}

export interface DeductActionResult {
  item: Item;
  logId: string;
}

type IdempotentActionType = 'CONSUME' | 'DISCARD' | 'RESTOCK';

// 幂等键槽位：同一 物品+动作 的失败请求保留键供重试复用，成功后轮换。
// 超时（响应丢失但服务端可能已写入）后再次点击 → 同一 logId → 服务端幂等挡掉重复扣减/补货。
const pendingLogIds = new Map<string, string>();

function intentKey(itemId: string, type: IdempotentActionType): string {
  return `${itemId}:${type}`;
}

async function runIdempotentAction(
  type: IdempotentActionType,
  itemId: string,
  url: string,
  buildBody: (logId: string) => Record<string, unknown>,
  fallbackError: string
): Promise<DeductActionResult> {
  const key = intentKey(itemId, type);
  let logId = pendingLogIds.get(key);
  if (!logId) {
    logId = generateClientEntityId('log');
    pendingLogIds.set(key, logId);
  }

  const data = await requestJson<{ item: Item; logId?: string }>(url, {
    method: 'POST',
    json: buildBody(logId),
    timeoutMs: 15000,
    fallbackError,
  });

  // 成功 → 轮换键，下一次点击是新意图
  pendingLogIds.delete(key);
  return { item: data.item, logId: data.logId ?? logId };
}

/** 消耗 (Consume) */
export function consume(opts: DeductActionOptions): Promise<DeductActionResult> {
  return runIdempotentAction(
    'CONSUME',
    opts.itemId,
    '/api/stock/consume',
    (logId) => ({
      itemId: opts.itemId,
      quantity: opts.quantity,
      type: 'CONSUME',
      reason: opts.reason,
      logId,
    }),
    '消耗记录失败'
  );
}

/** 报废 / 丢弃 (Discard) */
export function discard(opts: DeductActionOptions): Promise<DeductActionResult> {
  return runIdempotentAction(
    'DISCARD',
    opts.itemId,
    '/api/stock/consume',
    (logId) => ({
      itemId: opts.itemId,
      quantity: opts.quantity,
      type: 'DISCARD',
      reason: opts.reason,
      logId,
    }),
    '丢弃操作失败'
  );
}

/** 补货 (Restock)：无保质期物品的数量回补，沿用同一幂等键槽位模式 (ADR-0006) */
export function restock(opts: DeductActionOptions): Promise<DeductActionResult> {
  return runIdempotentAction(
    'RESTOCK',
    opts.itemId,
    '/api/stock/restock',
    (logId) => ({
      itemId: opts.itemId,
      quantity: opts.quantity,
      reason: opts.reason,
      logId,
    }),
    '补货记录失败'
  );
}

/** 撤销 (Revoke) 一条消耗/丢弃/补货流水 */
export async function revoke(opts: {
  logId: string;
}): Promise<{ item: Item; restoredQuantity: number }> {
  const data = await requestJson<{ item: Item; restoredQuantity: number }>(
    '/api/stock/logs/revoke',
    {
      method: 'POST',
      json: { logId: opts.logId },
      timeoutMs: 15000,
      fallbackError: '撤销失败',
    }
  );
  return { item: data.item, restoredQuantity: data.restoredQuantity };
}

/** 开封标记 (Mark as Opened / Unopened) */
export async function toggleOpened(opts: {
  itemId: string;
  opened: boolean;
  openedAt?: string;
}): Promise<{ item: Item }> {
  const data = await requestJson<{ item: Item }>(`/api/items/${opts.itemId}/open`, {
    method: 'POST',
    json: {
      opened: opts.opened,
      ...(opts.openedAt !== undefined ? { openedAt: opts.openedAt } : {}),
    },
    timeoutMs: 15000,
    fallbackError: '标记开封失败',
  });
  return { item: data.item };
}
