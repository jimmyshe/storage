import * as schema from '@/db/schema';
import { Category } from '@/types';
import { ApiError } from './errors';
import { generateClientEntityId } from './utils';
import { getDb } from './cf';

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
  const trimmedName = data.name?.trim();
  if (!trimmedName) {
    throw new ApiError('分类名称不能为空', 400);
  }

  const db = getDb();
  const id = generateClientEntityId('cat');
  const icon = data.icon || '🏷️';
  const color = data.color || '#16a34a';

  await db.insert(schema.categories).values({
    id,
    name: trimmedName,
    icon,
    color,
    sortOrder: Math.floor(Date.now() / 1000),
  });

  const all = await getAllCategories();
  return all.find((c) => c.id === id)!;
}
