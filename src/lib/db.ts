import { DatabaseSync } from 'node:sqlite';
import path from 'path';
import fs from 'fs';
import { Item, StockLog, Category, Location, ItemStatus, StockLogType } from '@/types';
import { getUserById } from './config';
import { calculateEffectiveExpiry, calculateExpiryStatus, formatDate } from './utils';

const DATA_DIR = path.join(process.cwd(), 'data');
const DB_PATH = path.join(DATA_DIR, 'app.db');

// Ensure data directory exists
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

let dbInstance: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (!dbInstance) {
    dbInstance = new DatabaseSync(DB_PATH);
    dbInstance.exec('PRAGMA journal_mode = WAL;');
    dbInstance.exec('PRAGMA foreign_keys = ON;');
    initDatabase(dbInstance);
  }
  return dbInstance;
}

function runTransaction<T>(db: DatabaseSync, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE TRANSACTION;');
  try {
    const res = fn();
    db.exec('COMMIT;');
    return res;
  } catch (err) {
    try {
      db.exec('ROLLBACK;');
    } catch {
      // rollback error ignore
    }
    throw err;
  }
}

function initDatabase(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS categories (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      icon TEXT NOT NULL DEFAULT '🏷️',
      color TEXT NOT NULL DEFAULT '#16a34a',
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS locations (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      parent_id TEXT,
      icon TEXT NOT NULL DEFAULT '📍',
      sort_order INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (parent_id) REFERENCES locations(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS items (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      barcode TEXT,
      category_id TEXT NOT NULL,
      location_id TEXT NOT NULL,
      quantity REAL NOT NULL DEFAULT 1,
      unit TEXT NOT NULL DEFAULT '件',
      images TEXT NOT NULL DEFAULT '[]',
      production_date TEXT,
      expiry_date TEXT,
      pao_days INTEGER,
      opened_at TEXT,
      price REAL,
      notes TEXT,
      status TEXT NOT NULL DEFAULT 'ACTIVE',
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (category_id) REFERENCES categories(id),
      FOREIGN KEY (location_id) REFERENCES locations(id)
    );

    CREATE INDEX IF NOT EXISTS idx_items_barcode ON items(barcode);
    CREATE INDEX IF NOT EXISTS idx_items_category ON items(category_id);
    CREATE INDEX IF NOT EXISTS idx_items_location ON items(location_id);
    CREATE INDEX IF NOT EXISTS idx_items_expiry ON items(expiry_date);
    CREATE INDEX IF NOT EXISTS idx_items_status ON items(status);

    CREATE TABLE IF NOT EXISTS stock_logs (
      id TEXT PRIMARY KEY,
      item_id TEXT NOT NULL,
      item_name TEXT NOT NULL,
      type TEXT NOT NULL,
      change_quantity REAL NOT NULL,
      remaining_quantity REAL NOT NULL,
      reason TEXT,
      user_id TEXT NOT NULL,
      user_name TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_logs_item ON stock_logs(item_id);
    CREATE INDEX IF NOT EXISTS idx_logs_created ON stock_logs(created_at);
  `);

  // Migration for PAO columns
  try {
    db.exec(`ALTER TABLE items ADD COLUMN pao_days INTEGER;`);
  } catch {}
  try {
    db.exec(`ALTER TABLE items ADD COLUMN opened_at TEXT;`);
  } catch {}

  // Migrate legacy 'OUTBOUND' logs to 'CONSUME'
  db.exec(`UPDATE stock_logs SET type = 'CONSUME' WHERE type = 'OUTBOUND';`);

  seedDefaultData(db);
}

function seedDefaultData(db: DatabaseSync) {
  const catCount = db.prepare('SELECT count(*) as count FROM categories').get() as { count: number };
  if (!catCount || catCount.count === 0) {
    const insertCat = db.prepare(
      'INSERT INTO categories (id, name, icon, color, sort_order) VALUES (?, ?, ?, ?, ?)'
    );
    const defaultCategories = [
      { id: 'cat_food', name: '食品生鲜', icon: '🍎', color: '#ef4444', sort_order: 1 },
      { id: 'cat_snack', name: '零食饮料', icon: '🥤', color: '#f97316', sort_order: 2 },
      { id: 'cat_med', name: '药品保健', icon: '💊', color: '#06b6d4', sort_order: 3 },
      { id: 'cat_daily', name: '洗护日化', icon: '🧴', color: '#3b82f6', sort_order: 4 },
      { id: 'cat_kitchen', name: '家居厨卫', icon: '🧼', color: '#10b981', sort_order: 5 },
      { id: 'cat_baby', name: '母婴儿童', icon: '🍼', color: '#ec4899', sort_order: 6 },
      { id: 'cat_digital', name: '数码电器', icon: '🔌', color: '#8b5cf6', sort_order: 7 },
      { id: 'cat_tool', name: '工具杂物', icon: '🧰', color: '#64748b', sort_order: 8 },
      { id: 'cat_clothes', name: '衣物鞋帽', icon: '👕', color: '#a855f7', sort_order: 9 },
      { id: 'cat_doc', name: '证件票据', icon: '📑', color: '#eab308', sort_order: 10 },
    ];
    for (const cat of defaultCategories) {
      insertCat.run(cat.id, cat.name, cat.icon, cat.color, cat.sort_order);
    }
  }

  const locCount = db.prepare('SELECT count(*) as count FROM locations').get() as { count: number };
  if (!locCount || locCount.count === 0) {
    const insertLoc = db.prepare(
      'INSERT INTO locations (id, name, parent_id, icon, sort_order) VALUES (?, ?, ?, ?, ?)'
    );
    const roots = [
      { id: 'loc_kitchen', name: '厨房', parent_id: null, icon: '🍳', sort_order: 1 },
      { id: 'loc_living', name: '客厅', parent_id: null, icon: '🛋️', sort_order: 2 },
      { id: 'loc_master_bedroom', name: '主卧', parent_id: null, icon: '🛏️', sort_order: 3 },
      { id: 'loc_bathroom', name: '卫生间', parent_id: null, icon: '🚿', sort_order: 4 },
      { id: 'loc_balcony', name: '阳台/储藏室', parent_id: null, icon: '🪴', sort_order: 5 },
    ];
    for (const loc of roots) {
      insertLoc.run(loc.id, loc.name, loc.parent_id, loc.icon, loc.sort_order);
    }

    const subLocs = [
      { id: 'loc_fridge_cold', name: '冰箱冷藏层', parent_id: 'loc_kitchen', icon: '🧊', sort_order: 1 },
      { id: 'loc_fridge_freeze', name: '冰箱冷冻层', parent_id: 'loc_kitchen', icon: '❄️', sort_order: 2 },
      { id: 'loc_kitchen_cabinet', name: '橱柜/调料架', parent_id: 'loc_kitchen', icon: '🧂', sort_order: 3 },
      { id: 'loc_living_tv', name: '电视柜抽屉', parent_id: 'loc_living', icon: '📺', sort_order: 1 },
      { id: 'loc_living_table', name: '茶几收纳盒', parent_id: 'loc_living', icon: '☕', sort_order: 2 },
      { id: 'loc_living_shoes', name: '玄关鞋柜', parent_id: 'loc_living', icon: '👟', sort_order: 3 },
      { id: 'loc_bedroom_closet', name: '主卧大衣柜', parent_id: 'loc_master_bedroom', icon: '👗', sort_order: 1 },
      { id: 'loc_bedroom_side', name: '床头柜', parent_id: 'loc_master_bedroom', icon: '🕯️', sort_order: 2 },
      { id: 'loc_bath_mirror', name: '镜柜', parent_id: 'loc_bathroom', icon: '🪞', sort_order: 1 },
      { id: 'loc_bath_cabinet', name: '洗漱台下柜', parent_id: 'loc_bathroom', icon: '🧴', sort_order: 2 },
      { id: 'loc_tools_box', name: '五金工具箱', parent_id: 'loc_balcony', icon: '🔨', sort_order: 1 },
    ];
    for (const loc of subLocs) {
      insertLoc.run(loc.id, loc.name, loc.parent_id, loc.icon, loc.sort_order);
    }
  }
}

// Helper functions for Locations
export function getAllLocations(): Location[] {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM locations ORDER BY sort_order ASC, name ASC').all() as any[];
  
  const map = new Map<string, any>();
  rows.forEach((r) => map.set(r.id, { ...r, parentId: r.parent_id, sortOrder: r.sort_order }));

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
      parentId: r.parent_id,
      icon: r.icon,
      sortOrder: r.sort_order,
      path: getPath(locObj),
    };
  });
}

export function getLocationTree(): Location[] {
  const all = getAllLocations();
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

export function createLocation(data: { name: string; parentId?: string | null; icon?: string }): Location {
  const db = getDb();
  const id = 'loc_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7);
  const icon = data.icon || '📍';
  const parentId = data.parentId || null;
  db.prepare('INSERT INTO locations (id, name, parent_id, icon, sort_order) VALUES (?, ?, ?, ?, ?)')
    .run(id, data.name.trim(), parentId, icon, Date.now());
  const all = getAllLocations();
  return all.find((l) => l.id === id)!;
}

export function updateLocation(id: string, data: { name?: string; parentId?: string | null; icon?: string }): Location {
  const db = getDb();
  if (data.name !== undefined) {
    db.prepare('UPDATE locations SET name = ? WHERE id = ?').run(data.name.trim(), id);
  }
  if (data.parentId !== undefined) {
    db.prepare('UPDATE locations SET parent_id = ? WHERE id = ?').run(data.parentId || null, id);
  }
  if (data.icon !== undefined) {
    db.prepare('UPDATE locations SET icon = ? WHERE id = ?').run(data.icon, id);
  }
  const all = getAllLocations();
  return all.find((l) => l.id === id)!;
}

export function deleteLocation(id: string): boolean {
  const db = getDb();
  const itemCheck = db.prepare('SELECT count(*) as count FROM items WHERE location_id = ?').get(id) as { count: number };
  if (itemCheck && itemCheck.count > 0) {
    throw new Error('该存放位置下仍有物品，无法直接删除');
  }
  db.prepare('DELETE FROM locations WHERE id = ?').run(id);
  return true;
}

// Helper functions for Categories
export function getAllCategories(): Category[] {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM categories ORDER BY sort_order ASC, name ASC').all() as any[];
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    icon: r.icon,
    color: r.color,
    sortOrder: r.sort_order,
  }));
}

export function createCategory(data: { name: string; icon?: string; color?: string }): Category {
  const db = getDb();
  const id = 'cat_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7);
  const icon = data.icon || '🏷️';
  const color = data.color || '#16a34a';
  db.prepare('INSERT INTO categories (id, name, icon, color, sort_order) VALUES (?, ?, ?, ?, ?)')
    .run(id, data.name.trim(), icon, color, Date.now());
  const all = getAllCategories();
  return all.find((c) => c.id === id)!;
}

// Helper functions for Items
export function mapItemRow(row: any, locationMap?: Map<string, string>): Item {
  let images: string[] = [];
  try {
    images = JSON.parse(row.images || '[]');
  } catch {
    images = [];
  }

  const creator = getUserById(row.created_by);
  const paoDays = row.pao_days !== null && row.pao_days !== undefined ? Number(row.pao_days) : null;
  const openedAt = row.opened_at || null;
  const effectiveExpiryDate = calculateEffectiveExpiry(row.expiry_date, openedAt, paoDays);

  return {
    id: row.id,
    name: row.name,
    barcode: row.barcode || null,
    categoryId: row.category_id,
    categoryName: row.category_name,
    categoryIcon: row.category_icon,
    categoryColor: row.category_color,
    locationId: row.location_id,
    locationName: row.location_name,
    locationPath: locationMap?.get(row.location_id) || row.location_name,
    quantity: Number(row.quantity),
    unit: row.unit || '件',
    images,
    productionDate: row.production_date || null,
    expiryDate: row.expiry_date || null,
    paoDays,
    openedAt,
    effectiveExpiryDate,
    price: row.price !== null && row.price !== undefined ? Number(row.price) : null,
    notes: row.notes || null,
    status: row.status as ItemStatus,
    createdBy: row.created_by,
    creatorName: creator?.displayName || row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function getItems(filters?: {
  categoryId?: string;
  locationId?: string;
  search?: string;
  status?: ItemStatus;
  expiryAlert?: 'expired' | 'critical' | 'warning';
  todayDate?: string;
}): Item[] {
  const db = getDb();
  const locs = getAllLocations();
  const locMap = new Map(locs.map((l) => [l.id, l.path || l.name]));

  let sql = `
    SELECT 
      i.*,
      c.name as category_name,
      c.icon as category_icon,
      c.color as category_color,
      l.name as location_name
    FROM items i
    LEFT JOIN categories c ON i.category_id = c.id
    LEFT JOIN locations l ON i.location_id = l.id
    WHERE 1=1
  `;
  const params: any[] = [];

  if (filters?.categoryId) {
    sql += ` AND i.category_id = ?`;
    params.push(filters.categoryId);
  }

  if (filters?.locationId) {
    const subLocIds = [filters.locationId];
    const queue = [filters.locationId];
    while (queue.length > 0) {
      const parent = queue.shift();
      const children = locs.filter((l) => l.parentId === parent).map((l) => l.id);
      children.forEach((c) => {
        subLocIds.push(c);
        queue.push(c);
      });
    }
    sql += ` AND i.location_id IN (${subLocIds.map(() => '?').join(',')})`;
    params.push(...subLocIds);
  }

  if (filters?.search) {
    const q = `%${filters.search.trim()}%`;
    sql += ` AND (i.name LIKE ? OR i.barcode LIKE ? OR i.notes LIKE ?)`;
    params.push(q, q, q);
  }

  if (filters?.status) {
    sql += ` AND i.status = ?`;
    params.push(filters.status);
  }

  sql += ` ORDER BY i.updated_at DESC`;

  const rows = db.prepare(sql).all(...params) as any[];
  let items = rows.map((r) => mapItemRow(r, locMap));

  if (filters?.expiryAlert) {
    items = items.filter((item) => {
      if (!item.effectiveExpiryDate || item.status === 'DEPLETED') return false;
      const statusInfo = calculateExpiryStatus(item.expiryDate, item.openedAt, item.paoDays);
      return statusInfo.status === filters.expiryAlert;
    });
  }

  return items;
}

export function getItemById(id: string): Item | null {
  const db = getDb();
  const locs = getAllLocations();
  const locMap = new Map(locs.map((l) => [l.id, l.path || l.name]));

  const sql = `
    SELECT 
      i.*,
      c.name as category_name,
      c.icon as category_icon,
      c.color as category_color,
      l.name as location_name
    FROM items i
    LEFT JOIN categories c ON i.category_id = c.id
    LEFT JOIN locations l ON i.location_id = l.id
    WHERE i.id = ?
  `;
  const row = db.prepare(sql).get(id) as any;
  if (!row) return null;
  return mapItemRow(row, locMap);
}

export function getItemByBarcode(barcode: string): Item | null {
  const db = getDb();
  const locs = getAllLocations();
  const locMap = new Map(locs.map((l) => [l.id, l.path || l.name]));

  const sql = `
    SELECT 
      i.*,
      c.name as category_name,
      c.icon as category_icon,
      c.color as category_color,
      l.name as location_name
    FROM items i
    LEFT JOIN categories c ON i.category_id = c.id
    LEFT JOIN locations l ON i.location_id = l.id
    WHERE i.barcode = ? AND i.status != 'DEPLETED'
    ORDER BY i.updated_at DESC
    LIMIT 1
  `;
  const row = db.prepare(sql).get(barcode) as any;
  if (!row) return null;
  return mapItemRow(row, locMap);
}

export function createItem(data: {
  name: string;
  barcode?: string | null;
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
}): Item {
  const db = getDb();
  const id = 'item_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7);
  const now = new Date().toISOString();

  const insertItem = db.prepare(`
    INSERT INTO items (
      id, name, barcode, category_id, location_id, quantity, unit, images,
      production_date, expiry_date, pao_days, opened_at, price, notes, status, created_by, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?, ?)
  `);

  const imagesJson = JSON.stringify(data.images || []);

  runTransaction(db, () => {
    insertItem.run(
      id,
      data.name.trim(),
      data.barcode ? data.barcode.trim() : null,
      data.categoryId,
      data.locationId,
      data.quantity,
      data.unit.trim() || '件',
      imagesJson,
      data.productionDate || null,
      data.expiryDate || null,
      data.paoDays !== undefined ? data.paoDays : null,
      data.openedAt || null,
      data.price ?? null,
      data.notes || null,
      data.userId,
      now,
      now
    );

    const logId = 'log_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7);
    db.prepare(`
      INSERT INTO stock_logs (
        id, item_id, item_name, type, change_quantity, remaining_quantity, reason, user_id, user_name, created_at
      ) VALUES (?, ?, ?, 'INBOUND', ?, ?, ?, ?, ?, ?)
    `).run(
      logId,
      id,
      data.name.trim(),
      data.quantity,
      data.quantity,
      '初始入库',
      data.userId,
      data.userName,
      now
    );
  });

  return getItemById(id)!;
}

export function updateItem(
  id: string,
  data: Partial<{
    name: string;
    barcode: string | null;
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
): Item | null {
  const current = getItemById(id);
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

  runTransaction(db, () => {
    db.prepare(`
      UPDATE items SET
        name = ?,
        barcode = ?,
        category_id = ?,
        location_id = ?,
        quantity = ?,
        unit = ?,
        images = ?,
        production_date = ?,
        expiry_date = ?,
        pao_days = ?,
        opened_at = ?,
        price = ?,
        notes = ?,
        status = ?,
        updated_at = ?
      WHERE id = ?
    `).run(
      data.name !== undefined ? data.name.trim() : current.name,
      data.barcode !== undefined ? (data.barcode ? data.barcode.trim() : null) : current.barcode,
      data.categoryId !== undefined ? data.categoryId : current.categoryId,
      data.locationId !== undefined ? data.locationId : current.locationId,
      newQuantity,
      data.unit !== undefined ? data.unit.trim() : current.unit,
      data.images !== undefined ? JSON.stringify(data.images) : JSON.stringify(current.images),
      data.productionDate !== undefined ? data.productionDate : current.productionDate,
      data.expiryDate !== undefined ? data.expiryDate : current.expiryDate,
      newPaoDays,
      newOpenedAt,
      data.price !== undefined ? data.price : current.price,
      data.notes !== undefined ? data.notes : current.notes,
      newStatus,
      now,
      id
    );

    // If quantity was explicitly changed, record ADJUST log
    if (data.quantity !== undefined && data.quantity !== current.quantity) {
      const diff = data.quantity - current.quantity;
      const logId = 'log_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7);
      db.prepare(`
        INSERT INTO stock_logs (
          id, item_id, item_name, type, change_quantity, remaining_quantity, reason, user_id, user_name, created_at
        ) VALUES (?, ?, ?, 'ADJUST', ?, ?, ?, ?, ?, ?)
      `).run(
        logId,
        id,
        data.name || current.name,
        diff,
        newQuantity,
        '手动编辑库存校准',
        userId,
        userName,
        now
      );
    }
  });

  return getItemById(id);
}

export function toggleItemOpened(
  itemId: string,
  opened: boolean,
  customOpenedAt?: string | null
): Item | null {
  const current = getItemById(itemId);
  if (!current) return null;
  const db = getDb();
  const now = new Date().toISOString();
  const finalOpenedAt = opened ? (customOpenedAt || formatDate(now)) : null;

  db.prepare(`
    UPDATE items SET
      opened_at = ?,
      updated_at = ?
    WHERE id = ?
  `).run(finalOpenedAt, now, itemId);

  return getItemById(itemId);
}

export function performConsume(
  itemId: string,
  deductQuantity: number,
  type: 'CONSUME' | 'DISCARD' = 'CONSUME',
  reason?: string,
  userId?: string,
  userName?: string
): { success: boolean; item?: Item; logId?: string; error?: string } {
  const current = getItemById(itemId);
  if (!current) return { success: false, error: '物品不存在' };
  if (current.quantity <= 0) return { success: false, error: '该物品已无库存' };

  const db = getDb();
  const now = new Date().toISOString();
  const actualDeduct = Math.min(deductQuantity, current.quantity);
  const remaining = Math.max(0, current.quantity - actualDeduct);
  const newStatus = remaining <= 0 ? 'DEPLETED' : current.status;

  const finalUserId = userId || 'user_admin';
  const finalUserName = userName || '管理员';
  const logId = 'log_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7);

  // Auto-open on first consumption if item has PAO sensitivity and is not yet opened
  const shouldAutoOpen = current.paoDays && current.paoDays > 0 && !current.openedAt;
  const todayStr = formatDate(now);

  runTransaction(db, () => {
    if (shouldAutoOpen) {
      db.prepare(`
        UPDATE items SET
          quantity = ?,
          status = ?,
          opened_at = ?,
          updated_at = ?
        WHERE id = ?
      `).run(remaining, newStatus, todayStr, now, itemId);
    } else {
      db.prepare(`
        UPDATE items SET
          quantity = ?,
          status = ?,
          updated_at = ?
        WHERE id = ?
      `).run(remaining, newStatus, now, itemId);
    }

    db.prepare(`
      INSERT INTO stock_logs (
        id, item_id, item_name, type, change_quantity, remaining_quantity, reason, user_id, user_name, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      logId,
      itemId,
      current.name,
      type,
      -actualDeduct,
      remaining,
      reason || (type === 'DISCARD' ? '过期或损坏丢弃' : '日常消耗'),
      finalUserId,
      finalUserName,
      now
    );
  });

  return { success: true, item: getItemById(itemId)!, logId };
}

export function revokeStockLog(
  logId: string
): { success: boolean; item?: Item; restoredQuantity?: number; error?: string } {
  const db = getDb();
  const log = db.prepare('SELECT * FROM stock_logs WHERE id = ?').get(logId) as any;
  if (!log) return { success: false, error: '流水记录不存在' };

  if (log.type !== 'CONSUME' && log.type !== 'DISCARD') {
    return { success: false, error: '仅支持撤销日常消耗或丢弃操作' };
  }

  const itemId = log.item_id;
  const current = getItemById(itemId);
  if (!current) {
    return { success: false, error: '关联物品已被彻底删除，无法回滚库存' };
  }

  const deductAmount = Math.abs(Number(log.change_quantity));
  const restoredQuantity = current.quantity + deductAmount;
  const now = new Date().toISOString();

  runTransaction(db, () => {
    db.prepare(`
      UPDATE items SET
        quantity = ?,
        status = 'ACTIVE',
        updated_at = ?
      WHERE id = ?
    `).run(restoredQuantity, now, itemId);

    db.prepare('DELETE FROM stock_logs WHERE id = ?').run(logId);
  });

  return { success: true, item: getItemById(itemId)!, restoredQuantity };
}

export function deleteItem(id: string): boolean {
  const db = getDb();
  db.prepare('DELETE FROM items WHERE id = ?').run(id);
  return true;
}

export function getStockLogs(limit = 100, itemId?: string): StockLog[] {
  const db = getDb();
  let sql = 'SELECT * FROM stock_logs';
  const params: any[] = [];
  if (itemId) {
    sql += ' WHERE item_id = ?';
    params.push(itemId);
  }
  sql += ' ORDER BY created_at DESC LIMIT ?';
  params.push(limit);

  const rows = db.prepare(sql).all(...params) as any[];
  return rows.map((r) => ({
    id: r.id,
    itemId: r.item_id,
    itemName: r.item_name,
    type: r.type as StockLogType,
    changeQuantity: Number(r.change_quantity),
    remainingQuantity: Number(r.remaining_quantity),
    reason: r.reason,
    userId: r.user_id,
    userName: r.user_name,
    createdAt: r.created_at,
  }));
}

export function getDashboardStats(todayDate: string) {
  const db = getDb();
  const allItems = getItems();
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
  const monthlyConsumption = (db.prepare(`
    SELECT count(*) as count FROM stock_logs 
    WHERE type IN ('CONSUME', 'DISCARD') AND created_at >= ?
  `).get(monthStart) as any)?.count || 0;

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