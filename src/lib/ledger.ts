import { and, eq, inArray, ne } from 'drizzle-orm';
import * as schema from '@/db/schema';
import { Item, ItemStatus } from '@/types';
import { getDb } from './cf';
import { getItemById } from './db';
import { ApiError } from './errors';
import { formatDate, generateClientEntityId } from './utils';

/**
 * 库存台账 (Inventory Ledger)
 *
 * 全库唯一拥有「数量 → 状态 → 开封时间」转移规则的 module。
 * 消耗 / 丢弃 / 撤销 / 盘点调整 / 开封标记 全部跨此 seam;
 * API 路由只做 HTTP 适配,不包含任何转移逻辑。
 */

export interface LedgerUser {
  id: string;
  displayName: string;
}

const DEFAULT_USER: LedgerUser = { id: 'user_admin', displayName: '管理员' };

function newLogId(): string {
  return generateClientEntityId('log');
}

/** 唯一的数量→状态转移规则:数量归零即耗尽,从耗尽补回即恢复在库 */
function transition(quantity: number, current: ItemStatus): ItemStatus {
  if (quantity <= 0) return 'DEPLETED';
  return current === 'DEPLETED' ? 'ACTIVE' : current;
}

export interface DeductOptions {
  itemId: string;
  quantity: number;
  reason?: string;
  user?: LedgerUser;
  /** 客户端生成的幂等键:同一 logId 的重试不会重复扣减 (ADR-0006) */
  logId?: string;
}

async function deduct(
  type: 'CONSUME' | 'DISCARD',
  opts: DeductOptions
): Promise<{ item: Item; logId: string }> {
  if (!Number.isFinite(opts.quantity) || opts.quantity <= 0) {
    throw new ApiError('扣减数量必须大于 0', 400);
  }

  const current = await getItemById(opts.itemId);
  if (!current) throw new ApiError('物品不存在', 404);

  const db = getDb();
  const logId = opts.logId || newLogId();

  // 幂等:同一 logId 的弱网重试直接返回现状 (ADR-0006)
  const existing = await db
    .select({ id: schema.stockLogs.id })
    .from(schema.stockLogs)
    .where(eq(schema.stockLogs.id, logId))
    .all();
  if (existing.length > 0) return { item: current, logId };

  if (current.quantity <= 0) throw new ApiError('该物品已无库存', 400);

  const now = new Date().toISOString();
  const actualDeduct = Math.min(opts.quantity, current.quantity);
  const remaining = Math.max(0, current.quantity - actualDeduct);
  const user = opts.user ?? DEFAULT_USER;

  const updateValues: Partial<typeof schema.items.$inferInsert> = {
    quantity: remaining,
    status: transition(remaining, current.status),
    updatedAt: now,
  };

  // ADR-0003:开封敏感物品首次消耗时联动开封标记
  if (current.paoDays && current.paoDays > 0 && !current.openedAt) {
    updateValues.openedAt = formatDate(now);
  }

  await db.batch([
    db.update(schema.items).set(updateValues).where(eq(schema.items.id, opts.itemId)),
    db.insert(schema.stockLogs).values({
      id: logId,
      itemId: opts.itemId,
      itemName: current.name,
      type,
      changeQuantity: -actualDeduct,
      remainingQuantity: remaining,
      reason: opts.reason || (type === 'DISCARD' ? '过期或损坏丢弃' : '日常消耗'),
      userId: user.id,
      userName: user.displayName,
      createdAt: now,
    }),
  ]);

  const item = await getItemById(opts.itemId);
  return { item: item!, logId };
}

/** 消耗 (Consume):日常使用导致数量减少 */
export function consume(opts: DeductOptions): Promise<{ item: Item; logId: string }> {
  return deduct('CONSUME', opts);
}

/** 报废 / 丢弃 (Discard):过期、破损等非正常清理 */
export function discard(opts: DeductOptions): Promise<{ item: Item; logId: string }> {
  return deduct('DISCARD', opts);
}

/** 补货 (Restock):无保质期物品的数量直接回补(有保质期的须走入库新建批次) */
export async function restock(opts: DeductOptions): Promise<{ item: Item; logId: string }> {
  if (!Number.isFinite(opts.quantity) || opts.quantity <= 0) {
    throw new ApiError('补货数量必须大于 0', 400);
  }

  const current = await getItemById(opts.itemId);
  if (!current) throw new ApiError('物品不存在', 404);

  const db = getDb();
  const logId = opts.logId || newLogId();

  // 幂等:同一 logId 的弱网重试直接返回现状 (ADR-0006)
  const existing = await db
    .select({ id: schema.stockLogs.id })
    .from(schema.stockLogs)
    .where(eq(schema.stockLogs.id, logId))
    .all();
  if (existing.length > 0) return { item: current, logId };

  // 有保质期的物品不允许直接补数量,批次差异需通过入库表达
  if (current.expiryDate != null || current.paoDays != null) {
    throw new ApiError('有保质期的物品请通过入库新建批次', 400);
  }

  const now = new Date().toISOString();
  const restocked = current.quantity + opts.quantity;
  const user = opts.user ?? DEFAULT_USER;

  await db.batch([
    db
      .update(schema.items)
      .set({
        quantity: restocked,
        status: transition(restocked, current.status),
        updatedAt: now,
      })
      .where(eq(schema.items.id, opts.itemId)),
    db.insert(schema.stockLogs).values({
      id: logId,
      itemId: opts.itemId,
      itemName: current.name,
      type: 'RESTOCK',
      changeQuantity: opts.quantity,
      remainingQuantity: restocked,
      reason: opts.reason || '补充库存',
      userId: user.id,
      userName: user.displayName,
      createdAt: now,
    }),
  ]);

  const item = await getItemById(opts.itemId);
  return { item: item!, logId };
}

/** 撤销 (Revoke):回滚一次消耗/丢弃/补货,恢复库存并物理删除该流水 (ADR-0002) */
export async function revoke(opts: {
  logId: string;
}): Promise<{ item: Item; restoredQuantity: number }> {
  const db = getDb();
  const log = (
    await db.select().from(schema.stockLogs).where(eq(schema.stockLogs.id, opts.logId)).all()
  )[0];
  if (!log) throw new ApiError('流水记录不存在', 404);
  if (log.type !== 'CONSUME' && log.type !== 'DISCARD' && log.type !== 'RESTOCK') {
    throw new ApiError('仅支持撤销日常消耗、丢弃或补货操作', 400);
  }

  const current = await getItemById(log.itemId);
  if (!current) throw new ApiError('关联物品已被彻底删除，无法回滚库存', 400);

  // 补货撤销是反向扣减:若补入数量已被部分消耗,则不允许直接撤销(应走盘点调整)
  const change = Math.abs(Number(log.changeQuantity));
  if (log.type === 'RESTOCK' && current.quantity < change) {
    throw new ApiError('补货数量已被部分消耗，无法撤销，请使用盘点调整', 400);
  }
  const restoredQuantity =
    log.type === 'RESTOCK' ? current.quantity - change : current.quantity + change;
  const now = new Date().toISOString();

  // ADR-0003:若被撤销的是该物品仅剩的消耗/丢弃流水,且开封标记正是该次流水
  // 联动打上的(openedAt 与流水同日),则一并撤销开封标记
  const otherDeductLogs = await db
    .select({ id: schema.stockLogs.id })
    .from(schema.stockLogs)
    .where(
      and(
        eq(schema.stockLogs.itemId, log.itemId),
        inArray(schema.stockLogs.type, ['CONSUME', 'DISCARD']),
        ne(schema.stockLogs.id, log.id)
      )
    )
    .all();
  const shouldClearOpenedAt =
    log.type !== 'RESTOCK' &&
    otherDeductLogs.length === 0 &&
    current.openedAt === formatDate(log.createdAt);

  await db.batch([
    db
      .update(schema.items)
      .set({
        quantity: restoredQuantity,
        status: transition(restoredQuantity, current.status),
        updatedAt: now,
        ...(shouldClearOpenedAt ? { openedAt: null } : {}),
      })
      .where(eq(schema.items.id, log.itemId)),
    db.delete(schema.stockLogs).where(eq(schema.stockLogs.id, log.id)),
  ]);

  const item = (await getItemById(log.itemId))!;
  return { item, restoredQuantity };
}

/** 盘点调整 (Adjust):实际清点数量与记录不一致时的人工校准 */
export async function adjust(opts: {
  itemId: string;
  quantity: number;
  reason?: string;
  user: LedgerUser;
}): Promise<{ item: Item; logId: string | null }> {
  if (!Number.isFinite(opts.quantity) || opts.quantity < 0) {
    throw new ApiError('盘点数量必须是不小于 0 的数字', 400);
  }

  const current = await getItemById(opts.itemId);
  if (!current) throw new ApiError('物品不存在', 404);
  if (opts.quantity === current.quantity) return { item: current, logId: null };

  const db = getDb();
  const now = new Date().toISOString();
  const logId = newLogId();

  await db.batch([
    db
      .update(schema.items)
      .set({
        quantity: opts.quantity,
        status: transition(opts.quantity, current.status),
        updatedAt: now,
      })
      .where(eq(schema.items.id, opts.itemId)),
    db.insert(schema.stockLogs).values({
      id: logId,
      itemId: opts.itemId,
      itemName: current.name,
      type: 'ADJUST',
      changeQuantity: opts.quantity - current.quantity,
      remainingQuantity: opts.quantity,
      reason: opts.reason || '盘点调整',
      userId: opts.user.id,
      userName: opts.user.displayName,
      createdAt: now,
    }),
  ]);

  const item = (await getItemById(opts.itemId))!;
  return { item, logId };
}

/** 开封标记 (Mark as Opened):手动记录物品首次开启时间 */
export async function markOpened(opts: {
  itemId: string;
  openedAt?: string | null;
}): Promise<Item> {
  const current = await getItemById(opts.itemId);
  if (!current) throw new ApiError('物品不存在', 404);

  const now = new Date().toISOString();
  await getDb()
    .update(schema.items)
    .set({ openedAt: opts.openedAt || formatDate(now), updatedAt: now })
    .where(eq(schema.items.id, opts.itemId));

  return (await getItemById(opts.itemId))!;
}

/** 取消开封标记 */
export async function markUnopened(opts: { itemId: string }): Promise<Item> {
  const current = await getItemById(opts.itemId);
  if (!current) throw new ApiError('物品不存在', 404);

  await getDb()
    .update(schema.items)
    .set({ openedAt: null, updatedAt: new Date().toISOString() })
    .where(eq(schema.items.id, opts.itemId));

  return (await getItemById(opts.itemId))!;
}
