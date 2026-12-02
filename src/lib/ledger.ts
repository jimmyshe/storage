import { and, desc, eq, inArray, like, ne, or, sql } from 'drizzle-orm';
import * as schema from '@/db/schema';
import { Item, ItemStatus, StockLog, StockLogType } from '@/types';
import { getDb } from './cf';
import { getUsers } from './config';
import { getAllLocations } from './db';
import { ApiError } from './errors';
import { calculateEffectiveExpiry, countExpiryAlerts, matchesExpiryAlert } from './expiry';
import { purgeUnreferencedImages } from './images';
import { canRestock, canRevokeLog } from './stockPolicy';
import { formatDate, generateClientEntityId } from './utils';

/**
 * 库存台账 (Inventory Ledger)
 *
 * 全库唯一拥有物品全生命周期「数量 → 状态 → 存放位置变迁 → 开封时间」
 * 转移规则的 module。入库 / 查询 / 编辑 / 消耗 / 丢弃 / 补货 / 撤销 /
 * 盘点调整 / 移位 / 开封标记 / 删除全部跨此 seam;API 路由只做 HTTP 适配。
 */

export interface LedgerUser {
  id: string;
  displayName: string;
}

const DEFAULT_USER: LedgerUser = { id: 'user_admin', displayName: '管理员' };

function newLogId(): string {
  return generateClientEntityId('log');
}

/** 唯一的数量→状态转移规则:数量归零即耗尽,否则在库 */
function transition(quantity: number): ItemStatus {
  return quantity <= 0 ? 'DEPLETED' : 'ACTIVE';
}

function parseImages(raw: string | null | undefined): string[] {
  try {
    const parsed = JSON.parse(raw || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function normalizeOptionalText(value: string | null | undefined): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  const trimmed = String(value).trim();
  return trimmed ? trimmed : null;
}

function normalizeOptionalNumber(
  value: number | string | null | undefined,
  fieldLabel: string
): number | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  const num = Number(value);
  if (!Number.isFinite(num)) {
    throw new ApiError(`${fieldLabel}必须是有效数字`, 400);
  }
  return num;
}

const ITEM_SELECT = {
  id: schema.items.id,
  name: schema.items.name,
  categoryId: schema.items.categoryId,
  categoryName: schema.categories.name,
  categoryIcon: schema.categories.icon,
  categoryColor: schema.categories.color,
  locationId: schema.items.locationId,
  locationName: schema.locations.name,
  quantity: schema.items.quantity,
  unit: schema.items.unit,
  images: schema.items.images,
  productionDate: schema.items.productionDate,
  expiryDate: schema.items.expiryDate,
  paoDays: schema.items.paoDays,
  openedAt: schema.items.openedAt,
  price: schema.items.price,
  notes: schema.items.notes,
  status: schema.items.status,
  createdBy: schema.items.createdBy,
  createdAt: schema.items.createdAt,
  updatedAt: schema.items.updatedAt,
};

type JoinedItemRow = {
  id: string;
  name: string;
  categoryId: string;
  categoryName: string | null;
  categoryIcon: string | null;
  categoryColor: string | null;
  locationId: string;
  locationName: string | null;
  quantity: number;
  unit: string;
  images: string;
  productionDate: string | null;
  expiryDate: string | null;
  paoDays: number | null;
  openedAt: string | null;
  price: number | null;
  notes: string | null;
  status: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
};

async function getUserMap(): Promise<Map<string, string>> {
  const users = await getUsers();
  return new Map(users.map((u) => [u.id, u.displayName]));
}

function mapItemRow(
  row: JoinedItemRow,
  locationMap: Map<string, string>,
  userMap: Map<string, string>
): Item {
  const paoDays = row.paoDays ?? null;
  const openedAt = row.openedAt ?? null;
  const expiryDate = row.expiryDate ?? null;

  return {
    id: row.id,
    name: row.name,
    categoryId: row.categoryId,
    categoryName: row.categoryName ?? undefined,
    categoryIcon: row.categoryIcon ?? undefined,
    categoryColor: row.categoryColor ?? undefined,
    locationId: row.locationId,
    locationName: row.locationName ?? undefined,
    locationPath: locationMap.get(row.locationId) || row.locationName || undefined,
    quantity: Number(row.quantity),
    unit: row.unit || '件',
    images: parseImages(row.images),
    productionDate: row.productionDate ?? null,
    expiryDate,
    paoDays,
    openedAt,
    effectiveExpiryDate: calculateEffectiveExpiry(expiryDate, openedAt, paoDays),
    price: row.price !== null && row.price !== undefined ? Number(row.price) : null,
    notes: row.notes || null,
    status: (row.status || 'ACTIVE') as ItemStatus,
    createdBy: row.createdBy,
    creatorName: userMap.get(row.createdBy) || row.createdBy,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

/** 轻量读取物品原始行,供写操作校验与状态计算,避免重复拉取全量位置/成员表 */
async function getRawItemRow(id: string) {
  const db = getDb();
  const rows = await db.select().from(schema.items).where(eq(schema.items.id, id)).all();
  return rows[0] ?? null;
}

// ----------------- Reads -----------------

export async function getItems(filters?: {
  categoryId?: string;
  locationId?: string;
  search?: string;
  status?: ItemStatus;
  expiryAlert?: 'expired' | 'critical' | 'warning';
}): Promise<Item[]> {
  const db = getDb();
  const [locs, userMap] = await Promise.all([getAllLocations(), getUserMap()]);
  const locMap = new Map(locs.map((l) => [l.id, l.path || l.name]));

  let subLocIds: string[] | null = null;
  if (filters?.locationId) {
    const visited = new Set<string>([filters.locationId]);
    const queue = [filters.locationId];
    while (queue.length > 0) {
      const parent = queue.shift()!;
      for (const loc of locs) {
        if (loc.parentId === parent && !visited.has(loc.id)) {
          visited.add(loc.id);
          queue.push(loc.id);
        }
      }
    }
    subLocIds = Array.from(visited);
  }

  const conditions = [];

  if (filters?.categoryId) {
    conditions.push(eq(schema.items.categoryId, filters.categoryId));
  }

  if (subLocIds && subLocIds.length > 0) {
    conditions.push(inArray(schema.items.locationId, subLocIds));
  }

  if (filters?.search && filters.search.trim()) {
    const q = `%${filters.search.trim()}%`;
    conditions.push(or(like(schema.items.name, q), like(schema.items.notes, q)));
  }

  if (filters?.status) {
    conditions.push(eq(schema.items.status, filters.status));
  }

  const rows = await db
    .select(ITEM_SELECT)
    .from(schema.items)
    .leftJoin(schema.categories, eq(schema.items.categoryId, schema.categories.id))
    .leftJoin(schema.locations, eq(schema.items.locationId, schema.locations.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(schema.items.updatedAt))
    .all();

  let items = rows.map((r) => mapItemRow(r, locMap, userMap));

  if (filters?.expiryAlert) {
    const level = filters.expiryAlert;
    items = items.filter((item) => matchesExpiryAlert(item, level));
  }

  return items;
}

export async function getItemById(id: string): Promise<Item | null> {
  const db = getDb();
  const [locs, userMap, rows] = await Promise.all([
    getAllLocations(),
    getUserMap(),
    db
      .select(ITEM_SELECT)
      .from(schema.items)
      .leftJoin(schema.categories, eq(schema.items.categoryId, schema.categories.id))
      .leftJoin(schema.locations, eq(schema.items.locationId, schema.locations.id))
      .where(eq(schema.items.id, id))
      .all(),
  ]);

  const row = rows[0];
  if (!row) return null;

  const locMap = new Map(locs.map((l) => [l.id, l.path || l.name]));
  return mapItemRow(row, locMap, userMap);
}

export async function getStockLogs(limit = 100, itemId?: string): Promise<StockLog[]> {
  const db = getDb();
  const safeLimit = Number.isFinite(limit) && limit > 0 ? Math.floor(limit) : 100;
  const rows = await db
    .select()
    .from(schema.stockLogs)
    .where(itemId ? eq(schema.stockLogs.itemId, itemId) : undefined)
    .orderBy(desc(schema.stockLogs.createdAt))
    .limit(safeLimit)
    .all();

  return rows.map((r) => ({
    id: r.id,
    itemId: r.itemId,
    itemName: r.itemName,
    type: r.type as StockLogType,
    changeQuantity: Number(r.changeQuantity),
    remainingQuantity: Number(r.remainingQuantity),
    reason: r.reason,
    userId: r.userId,
    userName: r.userName,
    createdAt: r.createdAt,
  }));
}

export async function getDashboardStats(todayDate: string) {
  const db = getDb();
  const monthStart = todayDate.substring(0, 7) + '-01';

  const [rows, monthlyLogs] = await Promise.all([
    db
      .select({
        status: schema.items.status,
        expiryDate: schema.items.expiryDate,
        openedAt: schema.items.openedAt,
        paoDays: schema.items.paoDays,
      })
      .from(schema.items)
      .all(),
    db
      .select({ count: sql<number>`count(*)` })
      .from(schema.stockLogs)
      .where(
        and(
          inArray(schema.stockLogs.type, ['CONSUME', 'DISCARD']),
          sql`${schema.stockLogs.createdAt} >= ${monthStart}`
        )
      )
      .all(),
  ]);

  const activeRows = rows.filter((r) => r.status !== 'DEPLETED');
  const depletedItems = rows.length - activeRows.length;

  const alertInputs = activeRows.map((r) => ({
    status: (r.status || 'ACTIVE') as ItemStatus,
    expiryDate: r.expiryDate,
    openedAt: r.openedAt,
    paoDays: r.paoDays,
    effectiveExpiryDate: calculateEffectiveExpiry(r.expiryDate, r.openedAt, r.paoDays),
  }));

  const { expired: expiredCount, critical: criticalCount, warning: warningCount } =
    countExpiryAlerts(alertInputs);

  return {
    totalItems: activeRows.length,
    depletedItems,
    expiredCount,
    criticalCount,
    warningCount,
    monthlyConsumption: Number(monthlyLogs[0]?.count || 0),
  };
}

// ----------------- Item Lifecycle Writes -----------------

export interface InboundInput {
  id?: string;
  name: string;
  categoryId: string;
  locationId: string;
  quantity: number | string;
  unit?: string;
  images?: string[];
  productionDate?: string | null;
  expiryDate?: string | null;
  paoDays?: number | string | null;
  openedAt?: string | null;
  price?: number | string | null;
  notes?: string | null;
  user: LedgerUser;
}

/** 入库 (Inbound): 原子写入物品与初始 INBOUND 流水,支持客户端实体 ID 幂等 (ADR-0006) */
export async function inbound(opts: InboundInput): Promise<Item> {
  const customId = typeof opts.id === 'string' ? opts.id.trim() : '';
  if (customId) {
    const existing = await getItemById(customId);
    if (existing) {
      return existing;
    }
  }

  const name = typeof opts.name === 'string' ? opts.name.trim() : '';
  if (!name) {
    throw new ApiError('物品名称不能为空', 400);
  }
  const categoryId = typeof opts.categoryId === 'string' ? opts.categoryId.trim() : '';
  if (!categoryId) {
    throw new ApiError('请选择物品分类', 400);
  }
  const locationId = typeof opts.locationId === 'string' ? opts.locationId.trim() : '';
  if (!locationId) {
    throw new ApiError('请选择存放位置', 400);
  }

  const quantity = Number(opts.quantity);
  if (!Number.isFinite(quantity) || quantity <= 0) {
    throw new ApiError('入库数量必须大于 0', 400);
  }

  const paoDays = normalizeOptionalNumber(opts.paoDays, '开封后有效天数') ?? null;
  if (paoDays !== null && paoDays <= 0) {
    throw new ApiError('开封后有效天数必须大于 0', 400);
  }

  const price = normalizeOptionalNumber(opts.price, '购入单价') ?? null;
  if (price !== null && price < 0) {
    throw new ApiError('购入单价不能为负数', 400);
  }

  if (opts.images !== undefined && !Array.isArray(opts.images)) {
    throw new ApiError('图片列表格式错误', 400);
  }

  const unit = typeof opts.unit === 'string' && opts.unit.trim() ? opts.unit.trim() : '件';
  const productionDate = normalizeOptionalText(opts.productionDate) ?? null;
  const expiryDate = normalizeOptionalText(opts.expiryDate) ?? null;
  // PAO 不变量:未设置开封后保质期时不允许残留 openedAt
  const openedAt = paoDays !== null ? (normalizeOptionalText(opts.openedAt) ?? null) : null;
  const notes = normalizeOptionalText(opts.notes) ?? null;
  const imagesJson = JSON.stringify(opts.images ?? []);

  const db = getDb();
  const id = customId || generateClientEntityId('item');
  const logId = newLogId();
  const now = new Date().toISOString();

  await db.batch([
    db.insert(schema.items).values({
      id,
      name,
      categoryId,
      locationId,
      quantity,
      unit,
      images: imagesJson,
      productionDate,
      expiryDate,
      paoDays,
      openedAt,
      price,
      notes,
      status: transition(quantity),
      createdBy: opts.user.id,
      createdAt: now,
      updatedAt: now,
    }),
    db.insert(schema.stockLogs).values({
      id: logId,
      itemId: id,
      itemName: name,
      type: 'INBOUND',
      changeQuantity: quantity,
      remainingQuantity: quantity,
      reason: '初始入库',
      userId: opts.user.id,
      userName: opts.user.displayName,
      createdAt: now,
    }),
  ]);

  return (await getItemById(id))!;
}

export interface UpdateItemInput {
  itemId: string;
  user: LedgerUser;
  name?: string;
  categoryId?: string;
  locationId?: string;
  quantity?: number | string | null;
  unit?: string;
  images?: string[];
  productionDate?: string | null;
  expiryDate?: string | null;
  paoDays?: number | string | null;
  openedAt?: string | null;
  price?: number | string | null;
  notes?: string | null;
  reason?: string;
}

/**
 * 物品原子编辑:在同一 db.batch 中统一校验元数据、按余量派生 status、
 * 写入盘点调整 (ADJUST) 与移位 (TRANSFER) 流水,提交后再清理孤儿 R2 图片。
 */
export async function updateItem(opts: UpdateItemInput): Promise<Item> {
  const current = await getRawItemRow(opts.itemId);
  if (!current) {
    throw new ApiError('物品不存在', 404);
  }

  let nextName = current.name;
  if (opts.name !== undefined) {
    const trimmed = typeof opts.name === 'string' ? opts.name.trim() : '';
    if (!trimmed) {
      throw new ApiError('物品名称不能为空', 400);
    }
    nextName = trimmed;
  }

  let nextCategoryId = current.categoryId;
  if (opts.categoryId !== undefined) {
    const trimmed = typeof opts.categoryId === 'string' ? opts.categoryId.trim() : '';
    if (!trimmed) {
      throw new ApiError('请选择物品分类', 400);
    }
    nextCategoryId = trimmed;
  }

  let nextLocationId = current.locationId;
  if (opts.locationId !== undefined) {
    const trimmed = typeof opts.locationId === 'string' ? opts.locationId.trim() : '';
    if (!trimmed) {
      throw new ApiError('请选择存放位置', 400);
    }
    nextLocationId = trimmed;
  }

  let nextUnit = current.unit;
  if (opts.unit !== undefined) {
    nextUnit = typeof opts.unit === 'string' && opts.unit.trim() ? opts.unit.trim() : '件';
  }

  const currentImages = parseImages(current.images);
  let nextImages = currentImages;
  if (opts.images !== undefined) {
    if (!Array.isArray(opts.images)) {
      throw new ApiError('图片列表格式错误', 400);
    }
    nextImages = opts.images;
  }

  const currentQuantity = Number(current.quantity);
  let nextQuantity = currentQuantity;
  if (opts.quantity !== undefined && opts.quantity !== null && opts.quantity !== '') {
    const qty = Number(opts.quantity);
    if (!Number.isFinite(qty) || qty < 0) {
      throw new ApiError('盘点数量必须是不小于 0 的数字', 400);
    }
    nextQuantity = qty;
  }

  const normalizedPao = normalizeOptionalNumber(opts.paoDays, '开封后有效天数');
  if (normalizedPao !== undefined && normalizedPao !== null && normalizedPao <= 0) {
    throw new ApiError('开封后有效天数必须大于 0', 400);
  }
  const nextPaoDays = normalizedPao !== undefined ? normalizedPao : (current.paoDays ?? null);

  const normalizedOpenedAt = normalizeOptionalText(opts.openedAt);
  // PAO 不变量:显式清空 paoDays 时联动清除开封标记
  const nextOpenedAt =
    normalizedPao === null
      ? null
      : normalizedOpenedAt !== undefined
        ? normalizedOpenedAt
        : (current.openedAt ?? null);

  const normalizedPrice = normalizeOptionalNumber(opts.price, '购入单价');
  if (normalizedPrice !== undefined && normalizedPrice !== null && normalizedPrice < 0) {
    throw new ApiError('购入单价不能为负数', 400);
  }
  const nextPrice =
    normalizedPrice !== undefined
      ? normalizedPrice
      : current.price !== null && current.price !== undefined
        ? Number(current.price)
        : null;

  const normalizedProd = normalizeOptionalText(opts.productionDate);
  const nextProductionDate =
    normalizedProd !== undefined ? normalizedProd : (current.productionDate ?? null);

  const normalizedExpiry = normalizeOptionalText(opts.expiryDate);
  const nextExpiryDate =
    normalizedExpiry !== undefined ? normalizedExpiry : (current.expiryDate ?? null);

  const normalizedNotes = normalizeOptionalText(opts.notes);
  const nextNotes = normalizedNotes !== undefined ? normalizedNotes : (current.notes ?? null);

  // status 严格由余量派生,永不接受外部传入
  const nextStatus = transition(nextQuantity);
  const db = getDb();
  const now = new Date().toISOString();

  const updateStmt = db
    .update(schema.items)
    .set({
      name: nextName,
      categoryId: nextCategoryId,
      locationId: nextLocationId,
      quantity: nextQuantity,
      unit: nextUnit,
      images: JSON.stringify(nextImages),
      productionDate: nextProductionDate,
      expiryDate: nextExpiryDate,
      paoDays: nextPaoDays,
      openedAt: nextOpenedAt,
      price: nextPrice,
      notes: nextNotes,
      status: nextStatus,
      updatedAt: now,
    })
    .where(eq(schema.items.id, opts.itemId));

  type BatchStmt = Parameters<typeof db.batch>[0][number];
  const extraStmts: BatchStmt[] = [];

  if (nextQuantity !== currentQuantity) {
    extraStmts.push(
      db.insert(schema.stockLogs).values({
        id: newLogId(),
        itemId: opts.itemId,
        itemName: nextName,
        type: 'ADJUST',
        changeQuantity: nextQuantity - currentQuantity,
        remainingQuantity: nextQuantity,
        reason: opts.reason?.trim() || '盘点调整',
        userId: opts.user.id,
        userName: opts.user.displayName,
        createdAt: now,
      })
    );
  }

  if (nextLocationId !== current.locationId) {
    const locs = await getAllLocations();
    const locMap = new Map(locs.map((l) => [l.id, l.path || l.name]));
    const fromLabel = locMap.get(current.locationId) || current.locationId;
    const toLabel = locMap.get(nextLocationId) || nextLocationId;
    extraStmts.push(
      db.insert(schema.stockLogs).values({
        id: newLogId(),
        itemId: opts.itemId,
        itemName: nextName,
        type: 'TRANSFER',
        changeQuantity: 0,
        remainingQuantity: nextQuantity,
        reason: `从「${fromLabel}」移至「${toLabel}」`,
        userId: opts.user.id,
        userName: opts.user.displayName,
        createdAt: now,
      })
    );
  }

  await db.batch([updateStmt, ...extraStmts]);

  if (opts.images !== undefined) {
    const removedImages = currentImages.filter((img) => !nextImages.includes(img));
    if (removedImages.length > 0) {
      await purgeUnreferencedImages(removedImages, opts.itemId);
    }
  }

  return (await getItemById(opts.itemId))!;
}

/** 删除物品并在提交后清理不再被任何其他物品引用的 R2 图片 */
export async function deleteItem(opts: { itemId: string }): Promise<boolean> {
  const current = await getRawItemRow(opts.itemId);
  if (!current) return false;

  const db = getDb();
  await db.delete(schema.items).where(eq(schema.items.id, opts.itemId));

  const currentImages = parseImages(current.images);
  if (currentImages.length > 0) {
    await purgeUnreferencedImages(currentImages, opts.itemId);
  }

  return true;
}

// ----------------- Stock & Open Operations -----------------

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

  const current = await getRawItemRow(opts.itemId);
  if (!current) throw new ApiError('物品不存在', 404);

  const db = getDb();
  const logId = opts.logId || newLogId();

  // 幂等:同一 logId 的弱网重试直接返回现状 (ADR-0006)
  const existing = await db
    .select({ id: schema.stockLogs.id })
    .from(schema.stockLogs)
    .where(eq(schema.stockLogs.id, logId))
    .all();
  if (existing.length > 0) return { item: (await getItemById(opts.itemId))!, logId };

  const currentQty = Number(current.quantity);
  if (currentQty <= 0) throw new ApiError('该物品已无库存', 400);

  const now = new Date().toISOString();
  const actualDeduct = Math.min(opts.quantity, currentQty);
  const remaining = Math.max(0, currentQty - actualDeduct);
  const user = opts.user ?? DEFAULT_USER;

  const updateValues: Partial<typeof schema.items.$inferInsert> = {
    quantity: remaining,
    status: transition(remaining),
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

  return { item: (await getItemById(opts.itemId))!, logId };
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

  const current = await getRawItemRow(opts.itemId);
  if (!current) throw new ApiError('物品不存在', 404);

  const db = getDb();
  const logId = opts.logId || newLogId();

  // 幂等:同一 logId 的弱网重试直接返回现状 (ADR-0006)
  const existing = await db
    .select({ id: schema.stockLogs.id })
    .from(schema.stockLogs)
    .where(eq(schema.stockLogs.id, logId))
    .all();
  if (existing.length > 0) return { item: (await getItemById(opts.itemId))!, logId };

  // 有保质期的物品不允许直接补数量,批次差异需通过入库表达
  if (!canRestock(current)) {
    throw new ApiError('有保质期的物品请通过入库新建批次', 400);
  }

  const now = new Date().toISOString();
  const restocked = Number(current.quantity) + opts.quantity;
  const user = opts.user ?? DEFAULT_USER;

  await db.batch([
    db
      .update(schema.items)
      .set({
        quantity: restocked,
        status: transition(restocked),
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

  return { item: (await getItemById(opts.itemId))!, logId };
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
  if (!canRevokeLog(log)) {
    throw new ApiError('仅支持撤销日常消耗、丢弃或补货操作', 400);
  }

  const current = await getRawItemRow(log.itemId);
  if (!current) throw new ApiError('关联物品已被彻底删除，无法回滚库存', 400);

  // 补货撤销是反向扣减:若补入数量已被部分消耗,则不允许直接撤销(应走盘点调整)
  const change = Math.abs(Number(log.changeQuantity));
  const currentQty = Number(current.quantity);
  if (log.type === 'RESTOCK' && currentQty < change) {
    throw new ApiError('补货数量已被部分消耗，无法撤销，请使用盘点调整', 400);
  }
  const restoredQuantity =
    log.type === 'RESTOCK' ? currentQty - change : currentQty + change;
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
        status: transition(restoredQuantity),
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

  const current = await getRawItemRow(opts.itemId);
  if (!current) throw new ApiError('物品不存在', 404);
  const currentQty = Number(current.quantity);
  if (opts.quantity === currentQty) {
    return { item: (await getItemById(opts.itemId))!, logId: null };
  }

  const db = getDb();
  const now = new Date().toISOString();
  const logId = newLogId();

  await db.batch([
    db
      .update(schema.items)
      .set({
        quantity: opts.quantity,
        status: transition(opts.quantity),
        updatedAt: now,
      })
      .where(eq(schema.items.id, opts.itemId)),
    db.insert(schema.stockLogs).values({
      id: logId,
      itemId: opts.itemId,
      itemName: current.name,
      type: 'ADJUST',
      changeQuantity: opts.quantity - currentQty,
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
  const current = await getRawItemRow(opts.itemId);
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
  const current = await getRawItemRow(opts.itemId);
  if (!current) throw new ApiError('物品不存在', 404);

  await getDb()
    .update(schema.items)
    .set({ openedAt: null, updatedAt: new Date().toISOString() })
    .where(eq(schema.items.id, opts.itemId));

  return (await getItemById(opts.itemId))!;
}
