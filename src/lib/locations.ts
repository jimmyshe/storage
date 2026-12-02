import { eq, sql } from 'drizzle-orm';
import * as schema from '@/db/schema';
import { Location } from '@/types';
import { getDb } from './cf';
import { ApiError } from './errors';
import { buildLocationTree, withLocationPaths } from './locationHierarchy';
import { generateClientEntityId } from './utils';

/**
 * 存放位置 (Location) 服务端 D1 存储 module。
 * 统一持有位置查询、树构造、父级校验与子位置/物品保护删除。
 */

export async function getAllLocations(): Promise<Location[]> {
  const db = getDb();
  const rows = await db
    .select()
    .from(schema.locations)
    .orderBy(schema.locations.sortOrder, schema.locations.name)
    .all();

  const mapped: Location[] = rows.map((r) => ({
    id: r.id,
    name: r.name,
    parentId: r.parentId,
    icon: r.icon,
    sortOrder: r.sortOrder,
  }));

  return withLocationPaths(mapped);
}

export async function getLocationTree(): Promise<Location[]> {
  const all = await getAllLocations();
  return buildLocationTree(all);
}

export async function createLocation(data: {
  name: string;
  parentId?: string | null;
  icon?: string;
}): Promise<Location> {
  const trimmedName = data.name?.trim();
  if (!trimmedName) {
    throw new ApiError('位置名称不能为空', 400);
  }

  const db = getDb();
  const parentId = data.parentId ? String(data.parentId).trim() || null : null;

  if (parentId) {
    const parentRows = await db
      .select({ id: schema.locations.id })
      .from(schema.locations)
      .where(eq(schema.locations.id, parentId))
      .all();
    if (parentRows.length === 0) {
      throw new ApiError('父级存放位置不存在', 400);
    }
  }

  const id = generateClientEntityId('loc');
  const icon = data.icon || '📍';

  await db.insert(schema.locations).values({
    id,
    name: trimmedName,
    parentId,
    icon,
    sortOrder: Math.floor(Date.now() / 1000),
  });

  const all = await getAllLocations();
  return all.find((l) => l.id === id)!;
}

export async function deleteLocation(id: string): Promise<boolean> {
  const db = getDb();
  const existing = await db
    .select({ id: schema.locations.id })
    .from(schema.locations)
    .where(eq(schema.locations.id, id))
    .all();

  if (existing.length === 0) {
    throw new ApiError('存放位置不存在', 404);
  }

  const childLocations = await db
    .select({ count: sql<number>`count(*)` })
    .from(schema.locations)
    .where(eq(schema.locations.parentId, id))
    .all();

  if ((childLocations[0]?.count || 0) > 0) {
    throw new ApiError('该存放位置下仍有子位置，请先删除子位置', 400);
  }

  const itemsInLocation = await db
    .select({ count: sql<number>`count(*)` })
    .from(schema.items)
    .where(eq(schema.items.locationId, id))
    .all();

  if ((itemsInLocation[0]?.count || 0) > 0) {
    throw new ApiError('该存放位置下仍有物品，无法直接删除', 400);
  }

  await db.delete(schema.locations).where(eq(schema.locations.id, id));
  return true;
}
