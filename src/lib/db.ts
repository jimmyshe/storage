import { eq, sql } from 'drizzle-orm';
import * as schema from '@/db/schema';
import { Category, Location } from '@/types';
import { generateClientEntityId } from './utils';
import { getDb } from './cf';

// ----------------- Locations -----------------

export async function getAllLocations(): Promise<Location[]> {
  const db = getDb();
  const rows = await db
    .select()
    .from(schema.locations)
    .orderBy(schema.locations.sortOrder, schema.locations.name)
    .all();

  const map = new Map<string, typeof rows[number]>();
  rows.forEach((r) => map.set(r.id, r));

  function getPath(loc: typeof rows[number]): string {
    const segments: string[] = [loc.name];
    const visited = new Set<string>([loc.id]);
    let curr = loc;
    while (curr.parentId && map.has(curr.parentId) && !visited.has(curr.parentId)) {
      curr = map.get(curr.parentId)!;
      visited.add(curr.id);
      segments.unshift(curr.name);
    }
    return segments.join(' / ');
  }

  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    parentId: r.parentId,
    icon: r.icon,
    sortOrder: r.sortOrder,
    path: getPath(r),
  }));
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
  const id = generateClientEntityId('loc');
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
  const id = generateClientEntityId('cat');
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
