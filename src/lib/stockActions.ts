import { Item } from '@/types';
import { fetchWithTimeout, generateClientEntityId } from './utils';

/**
 * 库存动作(客户端 seam)
 *
 * 消耗 / 丢弃 / 撤销的唯一客户端入口:统一超时保护、统一错误消息、
 * 统一幂等键管理 (ADR-0006)。页面只表达意图,不再各自拼 fetch 协议。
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

// 幂等键槽位:同一 物品+动作 的失败请求保留键供重试复用,成功后轮换。
// 超时(响应丢失但服务端可能已写入)后再次点击 → 同一 logId → 服务端幂等挡掉重复扣减。
const pendingLogIds = new Map<string, string>();

function intentKey(itemId: string, type: 'CONSUME' | 'DISCARD' | 'RESTOCK'): string {
  return `${itemId}:${type}`;
}

async function postJson(url: string, body: unknown, fallbackError: string): Promise<any> {
  const res = await fetchWithTimeout(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    timeoutMs: 15000,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || fallbackError);
  return data;
}

async function deduct(
  type: 'CONSUME' | 'DISCARD',
  opts: DeductActionOptions
): Promise<DeductActionResult> {
  const key = intentKey(opts.itemId, type);
  let logId = pendingLogIds.get(key);
  if (!logId) {
    logId = generateClientEntityId('log');
    pendingLogIds.set(key, logId);
  }

  const data = await postJson(
    '/api/stock/consume',
    { itemId: opts.itemId, quantity: opts.quantity, type, reason: opts.reason, logId },
    type === 'DISCARD' ? '丢弃操作失败' : '消耗记录失败'
  );

  // 成功 → 轮换键,下一次点击是新意图
  pendingLogIds.delete(key);
  return { item: data.item, logId: data.logId ?? logId };
}

/** 消耗 (Consume) */
export function consume(opts: DeductActionOptions): Promise<DeductActionResult> {
  return deduct('CONSUME', opts);
}

/** 报废 / 丢弃 (Discard) */
export function discard(opts: DeductActionOptions): Promise<DeductActionResult> {
  return deduct('DISCARD', opts);
}

/** 补货 (Restock):无保质期物品的数量回补,沿用同一幂等键槽位模式 (ADR-0006) */
export async function restock(opts: DeductActionOptions): Promise<DeductActionResult> {
  const key = intentKey(opts.itemId, 'RESTOCK');
  let logId = pendingLogIds.get(key);
  if (!logId) {
    logId = generateClientEntityId('log');
    pendingLogIds.set(key, logId);
  }

  const data = await postJson(
    '/api/stock/restock',
    { itemId: opts.itemId, quantity: opts.quantity, reason: opts.reason, logId },
    '补货记录失败'
  );

  // 成功 → 轮换键,下一次点击是新意图
  pendingLogIds.delete(key);
  return { item: data.item, logId: data.logId ?? logId };
}

/** 撤销 (Revoke) 一条消耗/丢弃流水 */
export async function revoke(opts: {
  logId: string;
}): Promise<{ item: Item; restoredQuantity: number }> {
  const data = await postJson('/api/stock/logs/revoke', { logId: opts.logId }, '撤销失败');
  return { item: data.item, restoredQuantity: data.restoredQuantity };
}
