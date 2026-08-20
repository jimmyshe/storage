import { drizzle } from 'drizzle-orm/d1';
import { eq, ne, desc, and, like, or, sql, inArray } from 'drizzle-orm';
import * as schema from '@/db/schema';
import { Item, StockLog, Category, Location, ItemStatus, StockLogType } from '@/types';
import { getUserById } from './config';
import { calculateEffectiveExpiry, calculateExpiryStatus, formatDate } from './utils';
import { getCfEnv, deleteR2Images, extractImageKey } from './cf';

export function getDb() {
  const env = getCfEnv();
  return drizzle(env.DB, { schema });
}

// ----------------- Locations -----------------

export async function getAllLocations(): Promise<Location[]> {
  const db = getDb();
  const rows = await db
    .select()
    .from(schema.locations)
    .orderBy(schema.locations.sortOrder, schema.locations.name)
    .all();

  const map = new Map<string, any>();
  rows.forEach((r) => map.set(r.id, { ...r }));

  function getPath(loc: any): string {
    const segments: string[] = [loc.name];
    let curr = loc;
    while (curr.parentId && map.has(curr.parentId)) {
      curr = map.get(curr.parentId);
      segments.unshift(curr.name);
    }
    return segments.join(' / ');
  }

  return rows.map((r) => {
    const locObj = map.get(r.id);
    return {
      id: r.id,
      name: r.name,
      parentId: r.parentId,
      icon: r.icon,
      sortOrder: r.sortOrder,
      path: getPath(locObj),
    };
  });
}

export async function getLocationTree(): Promise<Location[]> {
  const all = await getAllLocations();
  const map = new Map<string, Location>();
  all.forEach((l) => map.set(l.id, { ...l, children: [] }));

  const roots: Location[] = [];
  all.forEach((l) => {
    const node = map.get(l.id)!;
    if (l.parentId && map.has(l.parentId)) {
      const parent = map.get(l.parentId)!;
      parent.children = parent.children || [];
      parent.children.push(node);
    } else {
      roots.push(node);
    }
  });

  return roots;
}

export async function createLocation(data: {
  name: string;
  parentId?: string | null;
  icon?: string;
}): Promise<Location> {
  const db = getDb();
  const id = 'loc_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7);
  const icon = data.icon || '📍';
  const parentId = data.parentId || null;

  await db.insert(schema.locations).values({
    id,
    name: data.name.trim(),
    parentId,
    icon,
    sortOrder: Math.floor(Date.now() / 1000),
  });

  const all = await getAllLocations();
  return all.find((l) => l.id === id)!;
}

export async function updateLocation(
  id: string,
  data: { name?: string; parentId?: string | null; icon?: string }
): Promise<Location> {
  const db = getDb();
  const updateData: Partial<typeof schema.locations.$inferInsert> = {};

  if (data.name !== undefined) updateData.name = data.name.trim();
  if (data.parentId !== undefined) updateData.parentId = data.parentId || null;
  if (data.icon !== undefined) updateData.icon = data.icon;

  await db.update(schema.locations).set(updateData).where(eq(schema.locations.id, id));

  const all = await getAllLocations();
  return all.find((l) => l.id === id)!;
}

export async function deleteLocation(id: string): Promise<boolean> {
  const db = getDb();
  const itemsInLocation = await db
    .select({ count: sql<number>`count(*)` })
    .from(schema.items)
    .where(eq(schema.items.locationId, id))
    .all();

  const count = itemsInLocation[0]?.count || 0;
  if (count > 0) {
    throw new Error('该存放位置下仍有物品，无法直接删除');
  }

  await db.delete(schema.locations).where(eq(schema.locations.id, id));
  return true;
}

// ----------------- Categories -----------------

export async function getAllCategories(): Promise<Category[]> {
  const db = getDb();
  const rows = await db
    .select()
    .from(schema.categories)
    .orderBy(schema.categories.sortOrder, schema.categories.name)
    .all();

  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    icon: r.icon,
    color: r.color,
    sortOrder: r.sortOrder,
  }));
}

export async function createCategory(data: {
  name: string;
  icon?: string;
  color?: string;
}): Promise<Category> {
  const db = getDb();
  const id = 'cat_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7);
  const icon = data.icon || '🏷️';
  const color = data.color || '#16a34a';

  await db.insert(schema.categories).values({
    id,
    name: data.name.trim(),
    icon,
    color,
    sortOrder: Math.floor(Date.now() / 1000),
  });

  const all = await getAllCategories();
  return all.find((c) => c.id === id)!;
}

// ----------------- Items -----------------

export async function mapItemRow(
  row: any,
  locationMap?: Map<string, string>,
  userMap?: Map<string, string>
): Promise<Item> {
  let images: string[] = [];
  try {
    images = JSON.parse(row.images || '[]');
  } catch {
    images = [];
  }

  const paoDays = row.pao_days !== null && row.pao_days !== undefined ? Number(row.pao_days) : (row.paoDays ?? null);
  const openedAt = row.opened_at || row.openedAt || null;
  const expiryDate = row.expiry_date || row.expiryDate || null;
  const effectiveExpiryDate = calculateEffectiveExpiry(expiryDate, openedAt, paoDays);

  const createdBy = row.created_by || row.createdBy;
  let creatorName = userMap?.get(createdBy);
  if (!creatorName) {
    const creator = await getUserById(createdBy);
    creatorName = creator?.displayName || createdBy;
  }

  return {
    id: row.id,
    name: row.name,
    categoryId: row.category_id || row.categoryId,
    categoryName: row.category_name || row.categoryName,
    categoryIcon: row.category_icon || row.categoryIcon,
    categoryColor: row.category_color || row.categoryColor,
    locationId: row.location_id || row.locationId,
    locationName: row.location_name || row.locationName,
    locationPath: locationMap?.get(row.location_id || row.locationId) || row.location_name || row.locationName,
    quantity: Number(row.quantity),
    unit: row.unit || '件',
    images,
    productionDate: row.production_date || row.productionDate || null,
    expiryDate,
    paoDays,
    openedAt,
    effectiveExpiryDate,
    price: row.price !== null && row.price !== undefined ? Number(row.price) : null,
    notes: row.notes || null,
    status: (row.status || 'ACTIVE') as ItemStatus,
    createdBy,
    creatorName,
    createdAt: row.created_at || row.createdAt,
    updatedAt: row.updated_at || row.updatedAt,
  };
}

export async function getItems(filters?: {
  categoryId?: string;
  locationId?: string;
  search?: string;
  status?: ItemStatus;
  expiryAlert?: 'expired' | 'critical' | 'warning';
  todayDate?: string;
}): Promise<Item[]> {
  const db = getDb();
  const locs = await getAllLocations();
  const locMap = new Map(locs.map((l) => [l.id, l.path || l.name]));

  let subLocIds: string[] | null = null;
  if (filters?.locationId) {
    subLocIds = [filters.locationId];
    const queue = [filters.locationId];
    while (queue.length > 0) {
      const parent = queue.shift();
      const children = locs.filter((l) => l.parentId === parent).map((l) => l.id);
      children.forEach((c) => {
        subLocIds!.push(c);
        queue.push(c);
      });
    }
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

  const query = db
    .select({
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
    })
    .from(schema.items)
    .leftJoin(schema.categories, eq(schema.items.categoryId, schema.categories.id))
    .leftJoin(schema.locations, eq(schema.items.locationId, schema.locations.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(schema.items.updatedAt));

  const rows = await query.all();
  let items = await Promise.all(rows.map((r) => mapItemRow(r, locMap)));

  if (filters?.expiryAlert) {
    items = items.filter((item) => {
      if (!item.effectiveExpiryDate || item.status === 'DEPLETED') return false;
      const statusInfo = calculateExpiryStatus(item.expiryDate, item.openedAt, item.paoDays);
      return statusInfo.status === filters.expiryAlert;
    });
  }

  return items;
}

export async function getItemById(id: string): Promise<Item | null> {
  const db = getDb();
  const locs = await getAllLocations();
  const locMap = new Map(locs.map((l) => [l.id, l.path || l.name]));

  const rows = await db
    .select({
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
    })
    .from(schema.items)
    .leftJoin(schema.categories, eq(schema.items.categoryId, schema.categories.id))
    .leftJoin(schema.locations, eq(schema.items.locationId, schema.locations.id))
    .where(eq(schema.items.id, id))
    .all();

  const row = rows[0];
  if (!row) return null;
  return mapItemRow(row, locMap);
}

export async function createItem(data: {
  id?: string;
  name: string;
  categoryId: string;
  locationId: string;
  quantity: number;
  unit: string;
  images?: string[];
  productionDate?: string | null;
  expiryDate?: string | null;
  paoDays?: number | null;
  openedAt?: string | null;
  price?: number | null;
  notes?: string | null;
  userId: string;
  userName: string;
}): Promise<Item> {
  const db = getDb();
  const id = data.id || ('item_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7));

  // Check if item already exists with this id (idempotent retry from client)
  const existing = await getItemById(id);
  if (existing) {
    return existing;
  }

  const now = new Date().toISOString();
  const imagesJson = JSON.stringify(data.images || []);
  const logId = 'log_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7);

  await db.batch([
    db.insert(schema.items).values({
      id,
      name: data.name.trim(),
      categoryId: data.categoryId,
      locationId: data.locationId,
      quantity: data.quantity,
      unit: data.unit.trim() || '件',
      images: imagesJson,
      productionDate: data.productionDate || null,
      expiryDate: data.expiryDate || null,
      paoDays: data.paoDays !== undefined ? data.paoDays : null,
      openedAt: data.openedAt || null,
      price: data.price ?? null,
      notes: data.notes || null,
      status: 'ACTIVE',
      createdBy: data.userId,
      createdAt: now,
      updatedAt: now,
    }),
    db.insert(schema.stockLogs).values({
      id: logId,
      itemId: id,
      itemName: data.name.trim(),
      type: 'INBOUND',
      changeQuantity: data.quantity,
      remainingQuantity: data.quantity,
      reason: '初始入库',
      userId: data.userId,
      userName: data.userName,
      createdAt: now,
    }),
  ]);

  const created = await getItemById(id);
  return created!;
}

/**
 * Find images among candidate URLs/keys that are no longer referenced by any other item in D1.
 * If excludeItemId is provided, references on that specific item are ignored (useful during update/delete).
 */
export async function getOrphanedR2Images(
  candidateImages: string[],
  excludeItemId?: string
): Promise<string[]> {
  if (!candidateImages || candidateImages.length === 0) return [];

  const db = getDb();
  const orphaned: string[] = [];

  for (const candidate of candidateImages) {
    const key = extractImageKey(candidate);
    if (!key) continue;

    // Search D1 for any items whose images JSON contains this key/filename
    const matchingItems = await db
      .select({ id: schema.items.id, images: schema.items.images })
      .from(schema.items)
      .where(
        excludeItemId
          ? and(ne(schema.items.id, excludeItemId), like(schema.items.images, `%${key}%`))
          : like(schema.items.images, `%${key}%`)
      )
      .all();

    // Verify exact key presence in parsed JSON array
    const isStillReferenced = matchingItems.some((item) => {
      try {
        const parsed: string[] = JSON.parse(item.images || '[]');
        return parsed.some((img) => extractImageKey(img) === key);
      } catch {
        return false;
      }
    });

    if (!isStillReferenced) {
      orphaned.push(candidate);
    }
  }

  return orphaned;
}

export async function updateItem(
  id: string,
  data: Partial<{
    name: string;
    categoryId: string;
    locationId: string;
    quantity: number;
    unit: string;
    images: string[];
    productionDate: string | null;
    expiryDate: string | null;
    paoDays: number | null;
    openedAt: string | null;
    price: number | null;
    notes: string | null;
    status: ItemStatus;
  }>,
  userId: string,
  userName: string
): Promise<Item | null> {
  const current = await getItemById(id);
  if (!current) return null;

  const db = getDb();
  const now = new Date().toISOString();

  const newQuantity = data.quantity !== undefined ? data.quantity : current.quantity;
  let newStatus = data.status || current.status;
  if (newQuantity <= 0) {
    newStatus = 'DEPLETED';
  } else if (newStatus === 'DEPLETED' && newQuantity > 0) {
    newStatus = 'ACTIVE';
  }

  const newPaoDays = data.paoDays !== undefined ? data.paoDays : (current.paoDays ?? null);
  const newOpenedAt = data.openedAt !== undefined ? data.openedAt : (current.openedAt ?? null);

  const updateValues: Partial<typeof schema.items.$inferInsert> = {
    name: data.name !== undefined ? data.name.trim() : current.name,
    categoryId: data.categoryId !== undefined ? data.categoryId : current.categoryId,
    locationId: data.locationId !== undefined ? data.locationId : current.locationId,
    quantity: newQuantity,
    unit: data.unit !== undefined ? data.unit.trim() : current.unit,
    images: data.images !== undefined ? JSON.stringify(data.images) : JSON.stringify(current.images),
    productionDate: data.productionDate !== undefined ? data.productionDate : current.productionDate,
    expiryDate: data.expiryDate !== undefined ? data.expiryDate : current.expiryDate,
    paoDays: newPaoDays,
    openedAt: newOpenedAt,
    price: data.price !== undefined ? data.price : current.price,
    notes: data.notes !== undefined ? data.notes : current.notes,
    status: newStatus,
    updatedAt: now,
  };

  const batchOperations: any[] = [
    db.update(schema.items).set(updateValues).where(eq(schema.items.id, id)),
  ];

  // If quantity was explicitly changed, record ADJUST log
  if (data.quantity !== undefined && data.quantity !== current.quantity) {
    const diff = data.quantity - current.quantity;
    const logId = 'log_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7);
    batchOperations.push(
      db.insert(schema.stockLogs).values({
        id: logId,
        itemId: id,
        itemName: data.name || current.name,
        type: 'ADJUST',
        changeQuantity: diff,
        remainingQuantity: newQuantity,
        reason: '手动编辑库存校准',
        userId,
        userName,
        createdAt: now,
      })
    );
  }

  // 1. Commit DB updates first
  await db.batch(batchOperations as [any, ...any[]]);

  // 2. Clean up removed images from R2 post-commit if they are not shared with any other item
  if (data.images !== undefined) {
    const oldImages = current.images || [];
    const newImages = data.images || [];
    const removedImages = oldImages.filter((img) => !newImages.includes(img));
    if (removedImages.length > 0) {
      try {
        const orphaned = await getOrphanedR2Images(removedImages, id);
        if (orphaned.length > 0) {
          await deleteR2Images(orphaned);
        }
      } catch (err) {
        console.error(`Failed to clean up orphaned R2 images during update of item ${id}:`, err);
      }
    }
  }

  return getItemById(id);
}

export async function toggleItemOpened(
  itemId: string,
  opened: boolean,
  customOpenedAt?: string | null
): Promise<Item | null> {
  const current = await getItemById(itemId);
  if (!current) return null;
  const db = getDb();
  const now = new Date().toISOString();
  const finalOpenedAt = opened ? (customOpenedAt || formatDate(now)) : null;

  await db
    .update(schema.items)
    .set({
      openedAt: finalOpenedAt,
      updatedAt: now,
    })
    .where(eq(schema.items.id, itemId));

  return getItemById(itemId);
}

export async function performConsume(
  itemId: string,
  deductQuantity: number,
  type: 'CONSUME' | 'DISCARD' = 'CONSUME',
  reason?: string,
  userId?: string,
  userName?: string,
  logId?: string
): Promise<{ success: boolean; item?: Item; logId?: string; error?: string }> {
  const current = await getItemById(itemId);
  if (!current) return { success: false, error: '物品不存在' };

  const db = getDb();
  const finalLogId = logId || ('log_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7));

  // Check if logId already exists (idempotent retry)
  const existingLogs = await db
    .select()
    .from(schema.stockLogs)
    .where(eq(schema.stockLogs.id, finalLogId))
    .all();

  if (existingLogs.length > 0) {
    return { success: true, item: current, logId: finalLogId };
  }

  if (current.quantity <= 0) return { success: false, error: '该物品已无库存' };

  const now = new Date().toISOString();
  const actualDeduct = Math.min(deductQuantity, current.quantity);
  const remaining = Math.max(0, current.quantity - actualDeduct);
  const newStatus = remaining <= 0 ? 'DEPLETED' : current.status;

  const finalUserId = userId || 'user_admin';
  const finalUserName = userName || '管理员';

  // Auto-open on first consumption if item has PAO sensitivity and is not yet opened
  const shouldAutoOpen = current.paoDays && current.paoDays > 0 && !current.openedAt;
  const todayStr = formatDate(now);

  const updateItemValues: Partial<typeof schema.items.$inferInsert> = {
    quantity: remaining,
    status: newStatus,
    updatedAt: now,
  };
  if (shouldAutoOpen) {
    updateItemValues.openedAt = todayStr;
  }

  await db.batch([
    db.update(schema.items).set(updateItemValues).where(eq(schema.items.id, itemId)),
    db.insert(schema.stockLogs).values({
      id: finalLogId,
      itemId,
      itemName: current.name,
      type,
      changeQuantity: -actualDeduct,
      remainingQuantity: remaining,
      reason: reason || (type === 'DISCARD' ? '过期或损坏丢弃' : '日常消耗'),
      userId: finalUserId,
      userName: finalUserName,
      createdAt: now,
    }),
  ]);

  const updatedItem = await getItemById(itemId);
  return { success: true, item: updatedItem!, logId: finalLogId };
}

export async function revokeStockLog(
  logId: string
): Promise<{ success: boolean; item?: Item; restoredQuantity?: number; error?: string }> {
  const db = getDb();
  const logRows = await db
    .select()
    .from(schema.stockLogs)
    .where(eq(schema.stockLogs.id, logId))
    .all();

  const log = logRows[0];
  if (!log) return { success: false, error: '流水记录不存在' };

  if (log.type !== 'CONSUME' && log.type !== 'DISCARD') {
    return { success: false, error: '仅支持撤销日常消耗或丢弃操作' };
  }

  const itemId = log.itemId;
  const current = await getItemById(itemId);
  if (!current) {
    return { success: false, error: '关联物品已被彻底删除，无法回滚库存' };
  }

  const deductAmount = Math.abs(Number(log.changeQuantity));
  const restoredQuantity = current.quantity + deductAmount;
  const now = new Date().toISOString();

  await db.batch([
    db
      .update(schema.items)
      .set({
        quantity: restoredQuantity,
        status: 'ACTIVE',
        updatedAt: now,
      })
      .where(eq(schema.items.id, itemId)),
    db.delete(schema.stockLogs).where(eq(schema.stockLogs.id, logId)),
  ]);

  const restoredItem = await getItemById(itemId);
  return { success: true, item: restoredItem!, restoredQuantity };
}

export async function deleteItem(id: string): Promise<boolean> {
  const current = await getItemById(id);
  if (!current) return false;

  const db = getDb();
  // 1. Commit DB deletion first
  await db.delete(schema.items).where(eq(schema.items.id, id));

  // 2. Clean up orphaned images from R2 bucket post-deletion
  if (current.images && current.images.length > 0) {
    try {
      const orphaned = await getOrphanedR2Images(current.images, id);
      if (orphaned.length > 0) {
        await deleteR2Images(orphaned);
      }
    } catch (err) {
      console.error(`Failed to clean up orphaned R2 images during deletion of item ${id}:`, err);
    }
  }

  return true;
}

export async function getStockLogs(limit = 100, itemId?: string): Promise<StockLog[]> {
  const db = getDb();
  const query = db
    .select()
    .from(schema.stockLogs)
    .where(itemId ? eq(schema.stockLogs.itemId, itemId) : undefined)
    .orderBy(desc(schema.stockLogs.createdAt))
    .limit(limit);

  const rows = await query.all();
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
  const allItems = await getItems();
  const activeItems = allItems.filter((i) => i.status !== 'DEPLETED');
  const depletedItems = allItems.filter((i) => i.status === 'DEPLETED').length;

  let expiredCount = 0;
  let criticalCount = 0;
  let warningCount = 0;

  activeItems.forEach((item) => {
    if (!item.effectiveExpiryDate) return;
    const statusInfo = calculateExpiryStatus(item.expiryDate, item.openedAt, item.paoDays);
    if (statusInfo.status === 'expired') expiredCount++;
    else if (statusInfo.status === 'critical') criticalCount++;
    else if (statusInfo.status === 'warning') warningCount++;
  });

  const monthStart = todayDate.substring(0, 7) + '-01';
  const monthlyLogs = await db
    .select({ count: sql<number>`count(*)` })
    .from(schema.stockLogs)
    .where(
      and(
        inArray(schema.stockLogs.type, ['CONSUME', 'DISCARD']),
        sql`${schema.stockLogs.createdAt} >= ${monthStart}`
      )
    )
    .all();

  const monthlyConsumption = monthlyLogs[0]?.count || 0;

  return {
    totalItems: activeItems.length,
    depletedItems,
    expiredCount,
    criticalCount,
    warningCount,
    monthlyConsumption,
    monthlyOutbound: monthlyConsumption,
  };
}