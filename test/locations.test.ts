import { env } from 'cloudflare:workers';
import { drizzle } from 'drizzle-orm/d1';
import { beforeEach, describe, expect, it } from 'vitest';
import * as schema from '@/db/schema';
import { ApiError } from '@/lib/errors';
import {
  buildLocationTree,
  getLocationDescendantIds,
  withLocationPaths,
} from '@/lib/locationHierarchy';
import {
  createLocation,
  deleteLocation,
  getAllLocations,
  getLocationTree,
} from '@/lib/locations';
import { Location } from '@/types';

const db = () => drizzle(env.DB, { schema });

function collectIds(nodes: Location[]): string[] {
  const ids: string[] = [];
  for (const node of nodes) {
    ids.push(node.id);
    if (node.children?.length) {
      ids.push(...collectIds(node.children));
    }
  }
  return ids;
}

beforeEach(async () => {
  await db().delete(schema.stockLogs);
  await db().delete(schema.items);
  await db().delete(schema.locations);
  await db().delete(schema.categories);
});

describe('locationHierarchy 纯层级逻辑', () => {
  it('withLocationPaths 正确拼接多级路径且对环路免疫', () => {
    const normal = withLocationPaths([
      { id: 'r', name: '厨房', parentId: null },
      { id: 'c', name: '冰箱', parentId: 'r' },
      { id: 'g', name: '冷冻室', parentId: 'c' },
    ]);
    expect(normal.map((l) => l.path)).toEqual(['厨房', '厨房 / 冰箱', '厨房 / 冰箱 / 冷冻室']);

    const cyclic = withLocationPaths([
      { id: 'a', name: 'A', parentId: 'b' },
      { id: 'b', name: 'B', parentId: 'a' },
      { id: 's', name: '自环', parentId: 's' },
    ]);
    expect(cyclic.find((l) => l.id === 'a')?.path).toBe('B / A');
    expect(cyclic.find((l) => l.id === 'b')?.path).toBe('A / B');
    expect(cyclic.find((l) => l.id === 's')?.path).toBe('自环');
  });

  it('buildLocationTree 构建嵌套树且不修改输入对象', () => {
    const input: Location[] = [
      { id: 'r', name: '厨房', parentId: null, icon: '🍳', sortOrder: 1, path: '厨房' },
      { id: 'c', name: '冰箱', parentId: 'r', icon: '🧊', sortOrder: 2, path: '厨房 / 冰箱' },
      { id: 'g', name: '冷冻室', parentId: 'c', icon: '❄️', sortOrder: 3, path: '厨房 / 冰箱 / 冷冻室' },
    ];
    const tree = buildLocationTree(input);

    expect(tree).toHaveLength(1);
    expect(tree[0].id).toBe('r');
    expect(tree[0].children?.[0].id).toBe('c');
    expect(tree[0].children?.[0].children?.[0].id).toBe('g');
    expect(input[0].children).toBeUndefined();
  });

  it('buildLocationTree 对自环、二元环及指向环的节点安全破环，不丢节点且无循环引用', () => {
    const nodes: Location[] = [
      { id: 's', name: '自环', parentId: 's', icon: '📍', sortOrder: 1 },
      { id: 'd', name: '挂载节点', parentId: 'a', icon: '📍', sortOrder: 2 },
      { id: 'a', name: 'A', parentId: 'b', icon: '📍', sortOrder: 3 },
      { id: 'b', name: 'B', parentId: 'a', icon: '📍', sortOrder: 4 },
    ];

    const tree = buildLocationTree(nodes);
    const serialized = JSON.stringify(tree);
    expect(serialized).toBeTruthy();

    const flatIds = collectIds(tree).sort();
    expect(flatIds).toEqual(['a', 'b', 'd', 's']);
  });

  it('getLocationDescendantIds 查找全量后代并对环路免疫', () => {
    const rows = [
      { id: 'root', parentId: null },
      { id: 'child1', parentId: 'root' },
      { id: 'grand1', parentId: 'child1' },
      { id: 'other', parentId: null },
      { id: 'cyc1', parentId: 'cyc2' },
      { id: 'cyc2', parentId: 'cyc1' },
    ];

    expect(getLocationDescendantIds(rows, 'root')).toEqual(['root', 'child1', 'grand1']);
    expect(getLocationDescendantIds(rows, 'cyc1')).toEqual(['cyc1', 'cyc2']);
  });
});

describe('locations D1 集成', () => {
  it('createLocation 创建多级路径并拒绝空名称或不存在的父级', async () => {
    await expect(createLocation({ name: '   ' })).rejects.toMatchObject({
      status: 400,
      message: '位置名称不能为空',
    });

    await expect(createLocation({ name: '冰箱', parentId: 'missing_parent' })).rejects.toMatchObject({
      status: 400,
      message: '父级存放位置不存在',
    });

    const kitchen = await createLocation({ name: '厨房', icon: '🍳' });
    const fridge = await createLocation({ name: '冰箱', parentId: kitchen.id, icon: '🧊' });
    expect(fridge.path).toBe('厨房 / 冰箱');

    const tree = await getLocationTree();
    expect(tree).toHaveLength(1);
    expect(tree[0].children?.[0].id).toBe(fridge.id);

    const flat = await getAllLocations();
    expect(flat).toHaveLength(2);
  });

  it('deleteLocation 拒绝不存在的位置、有子位置的位置及有物品的位置，仅允许删除空叶位置', async () => {
    await expect(deleteLocation('nonexistent')).rejects.toMatchObject({
      status: 404,
      message: '存放位置不存在',
    });

    const parent = await createLocation({ name: '厨房' });
    const child = await createLocation({ name: '橱柜', parentId: parent.id });

    // 有子位置时禁止删除，防止悄然产生孤立子树
    await expect(deleteLocation(parent.id)).rejects.toSatisfy(
      (err) => err instanceof ApiError && err.status === 400 && err.message.includes('子位置')
    );

    // 绑定物品时禁止删除
    const now = new Date().toISOString();
    await db()
      .insert(schema.categories)
      .values({ id: 'cat1', name: '调味', icon: '🧂', color: '#16a34a', sortOrder: 1 });
    await db().insert(schema.items).values({
      id: 'item1',
      name: '生抽',
      categoryId: 'cat1',
      locationId: child.id,
      quantity: 1,
      unit: '瓶',
      images: '[]',
      status: 'ACTIVE',
      createdBy: 'u1',
      createdAt: now,
      updatedAt: now,
    });

    await expect(deleteLocation(child.id)).rejects.toSatisfy(
      (err) => err instanceof ApiError && err.status === 400 && err.message.includes('仍有物品')
    );

    // 清理物品后先删叶节点再删父节点均可成功
    await db().delete(schema.items);
    expect(await deleteLocation(child.id)).toBe(true);
    expect(await deleteLocation(parent.id)).toBe(true);
    expect(await getAllLocations()).toEqual([]);
  });
});
