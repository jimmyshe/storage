import { env } from 'cloudflare:workers';
import dayjs from 'dayjs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { drizzle } from 'drizzle-orm/d1';
import { eq } from 'drizzle-orm';
import * as schema from '@/db/schema';
import {
  adjust,
  consume,
  deleteItem,
  discard,
  getDashboardStats,
  getItemById,
  getItems,
  getStockLogs,
  inbound,
  markOpened,
  markUnopened,
  restock,
  revoke,
  updateItem,
} from '@/lib/ledger';
import { formatDate } from '@/lib/utils';

const db = () => drizzle(env.DB, { schema });
const USER = { id: 'u1', displayName: '测试员' };
const TODAY = formatDate(new Date().toISOString());

async function seedBase() {
  const now = new Date().toISOString();
  await db()
    .insert(schema.users)
    .values({ id: 'u1', username: 'u1', displayName: '测试员', pin: '1234', avatar: '👤', createdAt: now });
  await db()
    .insert(schema.categories)
    .values({ id: 'cat1', name: '食品', icon: '🍎', color: '#f00', sortOrder: 1 });
  await db()
    .insert(schema.locations)
    .values({ id: 'loc1', name: '厨房', parentId: null, icon: '🍳', sortOrder: 1 });
}

async function seedItem(overrides: Partial<typeof schema.items.$inferInsert> = {}) {
  const now = new Date().toISOString();
  const id = overrides.id ?? 'item1';
  await db()
    .insert(schema.items)
    .values({
      id,
      name: '牛奶',
      categoryId: 'cat1',
      locationId: 'loc1',
      quantity: 5,
      unit: '盒',
      images: '[]',
      status: 'ACTIVE',
      createdBy: 'u1',
      createdAt: now,
      updatedAt: now,
      ...overrides,
    });
  return id;
}

async function itemRow(id: string) {
  return (await db().select().from(schema.items).where(eq(schema.items.id, id)).all())[0];
}

async function logsOf(itemId: string) {
  return db().select().from(schema.stockLogs).where(eq(schema.stockLogs.itemId, itemId)).all();
}

beforeEach(async () => {
  await env.DB.exec('DELETE FROM stock_logs');
  await env.DB.exec('DELETE FROM items');
  await env.DB.exec('DELETE FROM users');
  await env.DB.exec('DELETE FROM categories');
  await env.DB.exec('DELETE FROM locations');
  await seedBase();
});

describe('消耗 (consume)', () => {
  it('扣减数量并写入 CONSUME 流水', async () => {
    const id = await seedItem();
    const { logId } = await consume({ itemId: id, quantity: 2, user: USER });

    expect((await itemRow(id)).quantity).toBe(3);
    const logs = await logsOf(id);
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({
      id: logId,
      type: 'CONSUME',
      changeQuantity: -2,
      remainingQuantity: 3,
      reason: '日常消耗',
      userId: 'u1',
      userName: '测试员',
    });
  });

  it('扣减超过库存时钳制到 0 并置为 DEPLETED', async () => {
    const id = await seedItem();
    await consume({ itemId: id, quantity: 99, user: USER });

    const row = await itemRow(id);
    expect(row.quantity).toBe(0);
    expect(row.status).toBe('DEPLETED');
    expect((await logsOf(id))[0].changeQuantity).toBe(-5);
  });

  it('同一 logId 的弱网重试不会重复扣减 (ADR-0006)', async () => {
    const id = await seedItem();
    const first = await consume({ itemId: id, quantity: 2, user: USER, logId: 'L1' });
    const second = await consume({ itemId: id, quantity: 2, user: USER, logId: 'L1' });

    expect(second.logId).toBe(first.logId);
    expect((await itemRow(id)).quantity).toBe(3);
    expect(await logsOf(id)).toHaveLength(1);
  });

  it('无库存时报错', async () => {
    const id = await seedItem({ quantity: 0, status: 'DEPLETED' });
    await expect(consume({ itemId: id, quantity: 1, user: USER })).rejects.toThrow('该物品已无库存');
  });

  it('物品不存在时报 404', async () => {
    await expect(consume({ itemId: 'nope', quantity: 1, user: USER })).rejects.toMatchObject({
      status: 404,
    });
  });

  it('开封敏感物品首次消耗时联动开封标记 (ADR-0003)', async () => {
    const id = await seedItem({ paoDays: 3 });
    await consume({ itemId: id, quantity: 1, user: USER });
    expect((await itemRow(id)).openedAt).toBe(TODAY);
  });

  it('非开封敏感物品不联动开封标记', async () => {
    const id = await seedItem();
    await consume({ itemId: id, quantity: 1, user: USER });
    expect((await itemRow(id)).openedAt).toBeNull();
  });

  it('已开封物品不覆盖既有开封时间', async () => {
    const id = await seedItem({ paoDays: 3, openedAt: '2026-01-01' });
    await consume({ itemId: id, quantity: 1, user: USER });
    expect((await itemRow(id)).openedAt).toBe('2026-01-01');
  });
});

describe('丢弃 (discard)', () => {
  it('写入 DISCARD 流水并使用默认丢弃原因', async () => {
    const id = await seedItem();
    await discard({ itemId: id, quantity: 1, user: USER });

    const logs = await logsOf(id);
    expect(logs[0]).toMatchObject({ type: 'DISCARD', reason: '过期或损坏丢弃' });
  });
});

describe('撤销 (revoke)', () => {
  it('恢复库存并物理删除流水 (ADR-0002)', async () => {
    const id = await seedItem();
    await consume({ itemId: id, quantity: 2, user: USER, logId: 'L1' });

    const { restoredQuantity } = await revoke({ logId: 'L1' });
    expect(restoredQuantity).toBe(5);
    expect((await itemRow(id)).quantity).toBe(5);
    expect(await logsOf(id)).toHaveLength(0);
  });

  it('撤销耗尽操作后状态恢复 ACTIVE', async () => {
    const id = await seedItem();
    await consume({ itemId: id, quantity: 5, user: USER, logId: 'L1' });
    expect((await itemRow(id)).status).toBe('DEPLETED');

    await revoke({ logId: 'L1' });
    expect((await itemRow(id)).status).toBe('ACTIVE');
  });

  it('撤销首次消耗时一并撤销联动开封标记 (ADR-0003)', async () => {
    const id = await seedItem({ paoDays: 3 });
    await consume({ itemId: id, quantity: 1, user: USER, logId: 'L1' });
    expect((await itemRow(id)).openedAt).toBe(TODAY);

    await revoke({ logId: 'L1' });
    expect((await itemRow(id)).openedAt).toBeNull();
  });

  it('撤销非首次消耗时保留开封标记', async () => {
    const id = await seedItem({ paoDays: 3 });
    await consume({ itemId: id, quantity: 1, user: USER, logId: 'L1' });
    await consume({ itemId: id, quantity: 1, user: USER, logId: 'L2' });

    await revoke({ logId: 'L2' });
    expect((await itemRow(id)).openedAt).toBe(TODAY);
  });

  it('不支持撤销 INBOUND / ADJUST 流水', async () => {
    const id = await seedItem();
    await adjust({ itemId: id, quantity: 8, user: USER });
    const adjustLog = (await logsOf(id))[0];

    await expect(revoke({ logId: adjustLog.id })).rejects.toThrow(
      '仅支持撤销日常消耗、丢弃或补货操作'
    );
  });

  it('流水不存在时报 404', async () => {
    await expect(revoke({ logId: 'nope' })).rejects.toMatchObject({ status: 404 });
  });
});

describe('补货 (restock)', () => {
  it('增加数量并写入 RESTOCK 流水(正向 changeQuantity + 结存)', async () => {
    const id = await seedItem();
    const { logId } = await restock({ itemId: id, quantity: 3, user: USER });

    expect((await itemRow(id)).quantity).toBe(8);
    const logs = await logsOf(id);
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({
      id: logId,
      type: 'RESTOCK',
      changeQuantity: 3,
      remainingQuantity: 8,
      reason: '补充库存',
      userId: 'u1',
      userName: '测试员',
    });
  });

  it('耗尽物品补货后恢复 ACTIVE', async () => {
    const id = await seedItem({ quantity: 0, status: 'DEPLETED' });
    await restock({ itemId: id, quantity: 2, user: USER });

    const row = await itemRow(id);
    expect(row.quantity).toBe(2);
    expect(row.status).toBe('ACTIVE');
  });

  it('有到期日的物品拒绝补货', async () => {
    const id = await seedItem({ expiryDate: '2027-01-01' });
    await expect(restock({ itemId: id, quantity: 1, user: USER })).rejects.toThrow(
      '有保质期的物品请通过入库新建批次'
    );
  });

  it('有开封保质期 (PAO) 的物品拒绝补货', async () => {
    const id = await seedItem({ paoDays: 30 });
    await expect(restock({ itemId: id, quantity: 1, user: USER })).rejects.toThrow(
      '有保质期的物品请通过入库新建批次'
    );
  });

  it('同一 logId 的弱网重试不会重复补货 (ADR-0006)', async () => {
    const id = await seedItem();
    const first = await restock({ itemId: id, quantity: 2, user: USER, logId: 'L1' });
    const second = await restock({ itemId: id, quantity: 2, user: USER, logId: 'L1' });

    expect(second.logId).toBe(first.logId);
    expect((await itemRow(id)).quantity).toBe(7);
    expect(await logsOf(id)).toHaveLength(1);
  });

  it('非法数量报错', async () => {
    const id = await seedItem();
    await expect(restock({ itemId: id, quantity: 0, user: USER })).rejects.toThrow(
      '补货数量必须大于 0'
    );
  });
});

describe('撤销补货 (revoke RESTOCK)', () => {
  it('扣回补入数量并物理删除流水', async () => {
    const id = await seedItem();
    await restock({ itemId: id, quantity: 3, user: USER, logId: 'L1' });
    expect((await itemRow(id)).quantity).toBe(8);

    const { restoredQuantity } = await revoke({ logId: 'L1' });
    expect(restoredQuantity).toBe(5);
    expect((await itemRow(id)).quantity).toBe(5);
    expect(await logsOf(id)).toHaveLength(0);
  });

  it('撤销恰好扣到 0 时置为 DEPLETED', async () => {
    const id = await seedItem({ quantity: 0, status: 'DEPLETED' });
    await restock({ itemId: id, quantity: 3, user: USER, logId: 'L1' });
    expect((await itemRow(id)).status).toBe('ACTIVE');

    await revoke({ logId: 'L1' });
    const row = await itemRow(id);
    expect(row.quantity).toBe(0);
    expect(row.status).toBe('DEPLETED');
  });

  it('补入数量已被部分消耗时拒绝撤销(不钳制到 0)', async () => {
    const id = await seedItem();
    await restock({ itemId: id, quantity: 3, user: USER, logId: 'L1' });
    await consume({ itemId: id, quantity: 6, user: USER, logId: 'L2' });
    expect((await itemRow(id)).quantity).toBe(2);

    await expect(revoke({ logId: 'L1' })).rejects.toThrow(
      '补货数量已被部分消耗，无法撤销，请使用盘点调整'
    );
    // 拒绝后库存保持不变,流水仍在
    expect((await itemRow(id)).quantity).toBe(2);
    expect(await logsOf(id)).toHaveLength(2);
  });
});

describe('盘点调整 (adjust)', () => {
  it('校准数量并写入 ADJUST 流水', async () => {
    const id = await seedItem();
    const { logId } = await adjust({ itemId: id, quantity: 8, user: USER });

    expect((await itemRow(id)).quantity).toBe(8);
    expect((await logsOf(id))[0]).toMatchObject({
      id: logId,
      type: 'ADJUST',
      changeQuantity: 3,
      remainingQuantity: 8,
    });
  });

  it('数量不变时不产生流水', async () => {
    const id = await seedItem();
    const { logId } = await adjust({ itemId: id, quantity: 5, user: USER });

    expect(logId).toBeNull();
    expect(await logsOf(id)).toHaveLength(0);
  });

  it('调到 0 置为 DEPLETED,从 0 调回恢复 ACTIVE', async () => {
    const id = await seedItem();
    await adjust({ itemId: id, quantity: 0, user: USER });
    expect((await itemRow(id)).status).toBe('DEPLETED');

    await adjust({ itemId: id, quantity: 3, user: USER });
    const row = await itemRow(id);
    expect(row.status).toBe('ACTIVE');
    expect(row.quantity).toBe(3);
  });

  it('非法数量报错', async () => {
    const id = await seedItem();
    await expect(adjust({ itemId: id, quantity: -1, user: USER })).rejects.toThrow(
      '盘点数量必须是不小于 0 的数字'
    );
  });
});

describe('开封标记 (markOpened / markUnopened)', () => {
  it('默认以今天作为开封日期', async () => {
    const id = await seedItem();
    await markOpened({ itemId: id });
    expect((await itemRow(id)).openedAt).toBe(TODAY);
  });

  it('支持自定义开封日期', async () => {
    const id = await seedItem();
    await markOpened({ itemId: id, openedAt: '2026-08-01' });
    expect((await itemRow(id)).openedAt).toBe('2026-08-01');
  });

  it('取消开封标记', async () => {
    const id = await seedItem({ openedAt: '2026-08-01' });
    await markUnopened({ itemId: id });
    expect((await itemRow(id)).openedAt).toBeNull();
  });

  it('物品不存在时报 404', async () => {
    await expect(markOpened({ itemId: 'nope' })).rejects.toMatchObject({ status: 404 });
  });
});

describe('入库 (inbound)', () => {
  it('原子写入物品与 INBOUND 流水，并返回完整富信息', async () => {
    const expiryDate = dayjs().add(20, 'day').format('YYYY-MM-DD');
    const created = await inbound({
      name: '  鲜牛奶  ',
      categoryId: 'cat1',
      locationId: 'loc1',
      quantity: 3,
      unit: '瓶',
      expiryDate,
      paoDays: 3,
      openedAt: TODAY,
      price: 18.5,
      notes: '冷藏',
      user: USER,
    });

    expect(created).toMatchObject({
      name: '鲜牛奶',
      categoryName: '食品',
      locationPath: '厨房',
      creatorName: '测试员',
      quantity: 3,
      unit: '瓶',
      status: 'ACTIVE',
      price: 18.5,
      paoDays: 3,
      openedAt: TODAY,
    });
    expect(created.effectiveExpiryDate).toBe(dayjs(TODAY).add(3, 'day').format('YYYY-MM-DD'));

    const logs = await logsOf(created.id);
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({
      type: 'INBOUND',
      changeQuantity: 3,
      remainingQuantity: 3,
      reason: '初始入库',
      userId: 'u1',
      userName: '测试员',
    });
  });

  it('相同客户端 id 的弱网重试幂等返回既有物品且不重复记流水 (ADR-0006)', async () => {
    const first = await inbound({
      id: 'item_idem_1',
      name: '燕麦奶',
      categoryId: 'cat1',
      locationId: 'loc1',
      quantity: 2,
      user: USER,
    });
    const second = await inbound({
      id: 'item_idem_1',
      name: '燕麦奶（重试）',
      categoryId: 'cat1',
      locationId: 'loc1',
      quantity: 99,
      user: USER,
    });

    expect(second.id).toBe(first.id);
    expect(second.quantity).toBe(2);
    expect(await logsOf('item_idem_1')).toHaveLength(1);
  });

  it('入库校验拦截非法名称、分类、位置、数量、PAO 与价格', async () => {
    await expect(
      inbound({ name: '   ', categoryId: 'cat1', locationId: 'loc1', quantity: 1, user: USER })
    ).rejects.toMatchObject({ status: 400, message: '物品名称不能为空' });

    await expect(
      inbound({ name: '苹果', categoryId: '', locationId: 'loc1', quantity: 1, user: USER })
    ).rejects.toMatchObject({ status: 400, message: '请选择物品分类' });

    await expect(
      inbound({ name: '苹果', categoryId: 'cat1', locationId: '', quantity: 1, user: USER })
    ).rejects.toMatchObject({ status: 400, message: '请选择存放位置' });

    await expect(
      inbound({ name: '苹果', categoryId: 'cat1', locationId: 'loc1', quantity: 0, user: USER })
    ).rejects.toMatchObject({ status: 400, message: '入库数量必须大于 0' });

    await expect(
      inbound({ name: '苹果', categoryId: 'cat1', locationId: 'loc1', quantity: 1, paoDays: 0, user: USER })
    ).rejects.toMatchObject({ status: 400, message: '开封后有效天数必须大于 0' });

    await expect(
      inbound({ name: '苹果', categoryId: 'cat1', locationId: 'loc1', quantity: 1, price: -1, user: USER })
    ).rejects.toMatchObject({ status: 400, message: '购入单价不能为负数' });
  });

  it('未设置 PAO 时强制清空 openedAt 不变量', async () => {
    const created = await inbound({
      name: '抽纸',
      categoryId: 'cat1',
      locationId: 'loc1',
      quantity: 4,
      paoDays: null,
      openedAt: TODAY,
      user: USER,
    });

    expect(created.paoDays).toBeNull();
    expect(created.openedAt).toBeNull();
  });
});

describe('编辑与原子协调 (updateItem)', () => {
  const r2Keys: string[] = [];

  afterEach(async () => {
    for (const key of r2Keys.splice(0)) {
      await env.BUCKET.delete(key);
    }
  });

  it('余量调至 0 自动置为 DEPLETED，调回正数恢复 ACTIVE，且无视外部 stale status', async () => {
    const id = await seedItem({ quantity: 5, status: 'ACTIVE' });

    const depleted = await updateItem({
      itemId: id,
      user: USER,
      name: '低脂牛奶',
      quantity: 0,
      status: 'ACTIVE', // 模拟旧表单传入过期 status
    } as any);

    expect(depleted.name).toBe('低脂牛奶');
    expect(depleted.quantity).toBe(0);
    expect(depleted.status).toBe('DEPLETED');

    const restored = await updateItem({
      itemId: id,
      user: USER,
      quantity: 3,
      status: 'DEPLETED',
    } as any);

    expect(restored.quantity).toBe(3);
    expect(restored.status).toBe('ACTIVE');

    const logs = await logsOf(id);
    expect(logs).toHaveLength(2);
    expect(logs.map((l) => ({ type: l.type, change: l.changeQuantity, rem: l.remainingQuantity }))).toEqual([
      { type: 'ADJUST', change: -5, rem: 0 },
      { type: 'ADJUST', change: 3, rem: 3 },
    ]);
  });

  it('局部编辑保留未传入的 price/paoDays/openedAt/notes/images/quantity，显式传 null/空串才清空 price', async () => {
    const id = await seedItem({
      price: 29.9,
      paoDays: 30,
      openedAt: '2026-08-01',
      notes: '避光',
      images: JSON.stringify(['/api/images/keep.jpg']),
      quantity: 5,
    });

    const partial = await updateItem({ itemId: id, user: USER, name: '新牛奶' });
    expect(partial.name).toBe('新牛奶');
    expect(partial.price).toBe(29.9);
    expect(partial.paoDays).toBe(30);
    expect(partial.openedAt).toBe('2026-08-01');
    expect(partial.notes).toBe('避光');
    expect(partial.images).toEqual(['/api/images/keep.jpg']);
    expect(partial.quantity).toBe(5);
    expect(await logsOf(id)).toHaveLength(0);

    const cleared = await updateItem({ itemId: id, user: USER, price: '' });
    expect(cleared.price).toBeNull();
  });

  it('PAO 不变量：清空 paoDays 一并清空 openedAt；修改 openedAt 时重算有效截止日', async () => {
    const id = await seedItem({
      expiryDate: '2027-06-01',
      paoDays: 30,
      openedAt: '2026-08-01',
    });

    const updatedOpen = await updateItem({
      itemId: id,
      user: USER,
      openedAt: '2026-08-10',
    });
    expect(updatedOpen.openedAt).toBe('2026-08-10');
    expect(updatedOpen.effectiveExpiryDate).toBe('2026-09-09');

    const clearedPao = await updateItem({
      itemId: id,
      user: USER,
      paoDays: null,
      openedAt: '2026-08-10', // 即使残留传入也必须被清空
    });
    expect(clearedPao.paoDays).toBeNull();
    expect(clearedPao.openedAt).toBeNull();
    expect(clearedPao.effectiveExpiryDate).toBe('2027-06-01');
  });

  it('变更存放位置自动写入 TRANSFER 流水，同时改余量与位置在同一 batch 写入两条流水', async () => {
    await db().insert(schema.locations).values({
      id: 'loc2',
      name: '冰箱',
      parentId: 'loc1',
      icon: '🧊',
      sortOrder: 2,
    });

    const id = await seedItem({ locationId: 'loc1', quantity: 5 });

    await updateItem({ itemId: id, user: USER, locationId: 'loc2' });
    const afterTransfer = await logsOf(id);
    expect(afterTransfer).toHaveLength(1);
    expect(afterTransfer[0]).toMatchObject({
      type: 'TRANSFER',
      changeQuantity: 0,
      remainingQuantity: 5,
      reason: '从「厨房」移至「厨房 / 冰箱」',
    });

    await updateItem({
      itemId: id,
      user: USER,
      name: '鲜奶',
      locationId: 'loc1',
      quantity: 2,
    });
    const combined = await logsOf(id);
    expect(combined).toHaveLength(3);
    const latestTwo = combined.slice(1);
    expect(latestTwo.map((l) => l.type)).toEqual(['ADJUST', 'TRANSFER']);
    expect(latestTwo[0]).toMatchObject({
      itemName: '鲜奶',
      changeQuantity: -3,
      remainingQuantity: 2,
    });
    expect(latestTwo[1]).toMatchObject({
      itemName: '鲜奶',
      changeQuantity: 0,
      remainingQuantity: 2,
      reason: '从「厨房 / 冰箱」移至「厨房」',
    });
  });

  it('编辑校验拦截非法字段与不存在物品', async () => {
    const id = await seedItem();

    await expect(updateItem({ itemId: 'nope', user: USER, name: 'x' })).rejects.toMatchObject({
      status: 404,
    });
    await expect(updateItem({ itemId: id, user: USER, name: '  ' })).rejects.toMatchObject({
      status: 400,
      message: '物品名称不能为空',
    });
    await expect(updateItem({ itemId: id, user: USER, quantity: -2 })).rejects.toMatchObject({
      status: 400,
      message: '盘点数量必须是不小于 0 的数字',
    });
    await expect(updateItem({ itemId: id, user: USER, paoDays: 0 })).rejects.toMatchObject({
      status: 400,
      message: '开封后有效天数必须大于 0',
    });
    await expect(updateItem({ itemId: id, user: USER, price: -5 })).rejects.toMatchObject({
      status: 400,
      message: '购入单价不能为负数',
    });
  });

  it('移除图片后仅清理未被引用的 R2 对象，保留其他物品共用的照片', async () => {
    const sharedKey = 'img_shared_edit.jpg';
    const orphanKey = 'img_orphan_edit.jpg';
    r2Keys.push(sharedKey, orphanKey);

    await env.BUCKET.put(sharedKey, 'shared-bytes');
    await env.BUCKET.put(orphanKey, 'orphan-bytes');

    const item1 = await seedItem({
      id: 'item_img_1',
      images: JSON.stringify([`/api/images/${sharedKey}`, `/api/images/${orphanKey}`]),
    });
    await seedItem({
      id: 'item_img_2',
      images: JSON.stringify([`/api/images/${sharedKey}`]),
    });

    await updateItem({ itemId: item1, user: USER, images: [] });

    expect(await env.BUCKET.get(orphanKey)).toBeNull();
    expect(await env.BUCKET.get(sharedKey)).not.toBeNull();
  });
});

describe('删除物品 (deleteItem)', () => {
  const r2Keys: string[] = [];

  afterEach(async () => {
    for (const key of r2Keys.splice(0)) {
      await env.BUCKET.delete(key);
    }
  });

  it('删除物品并清理孤儿 R2 图片，保留共用图片；不存在时返回 false', async () => {
    expect(await deleteItem({ itemId: 'nope' })).toBe(false);

    const sharedKey = 'img_shared_del.jpg';
    const orphanKey = 'img_orphan_del.jpg';
    r2Keys.push(sharedKey, orphanKey);

    await env.BUCKET.put(sharedKey, 'shared-bytes');
    await env.BUCKET.put(orphanKey, 'orphan-bytes');

    const item1 = await seedItem({
      id: 'item_del_1',
      images: JSON.stringify([`/api/images/${sharedKey}`, `/api/images/${orphanKey}`]),
    });
    const item2 = await seedItem({
      id: 'item_del_2',
      images: JSON.stringify([`/api/images/${sharedKey}`]),
    });

    expect(await deleteItem({ itemId: item1 })).toBe(true);
    expect(await getItemById(item1)).toBeNull();
    expect(await env.BUCKET.get(orphanKey)).toBeNull();
    expect(await env.BUCKET.get(sharedKey)).not.toBeNull();

    // 最后一个引用该图片的物品也删除后，共享图片随即清理
    expect(await deleteItem({ itemId: item2 })).toBe(true);
    expect(await env.BUCKET.get(sharedKey)).toBeNull();
  });
});

describe('查询与看板统计 (getItems / getStockLogs / getDashboardStats)', () => {
  it('getItems 支持子位置树过滤、品类、关键词、状态及临期档位过滤', async () => {
    await db()
      .insert(schema.categories)
      .values({ id: 'cat2', name: '日用品', icon: '🧻', color: '#00f', sortOrder: 2 });
    await db().insert(schema.locations).values([
      { id: 'loc2', name: '冰箱', parentId: 'loc1', icon: '🧊', sortOrder: 2 },
      { id: 'loc3', name: '客厅', parentId: null, icon: '🛋️', sortOrder: 3 },
    ]);

    const criticalDate = dayjs().add(3, 'day').format('YYYY-MM-DD');
    const normalDate = dayjs().add(60, 'day').format('YYYY-MM-DD');

    await seedItem({
      id: 'i_child_crit',
      name: '巴氏鲜奶',
      categoryId: 'cat1',
      locationId: 'loc2',
      expiryDate: criticalDate,
      notes: '早餐用',
    });
    await seedItem({
      id: 'i_root_norm',
      name: '全麦面包',
      categoryId: 'cat1',
      locationId: 'loc1',
      expiryDate: normalDate,
    });
    await seedItem({
      id: 'i_other_dep',
      name: '抽纸',
      categoryId: 'cat2',
      locationId: 'loc3',
      quantity: 0,
      status: 'DEPLETED',
    });

    const inKitchenTree = await getItems({ locationId: 'loc1' });
    expect(inKitchenTree.map((i) => i.id).sort()).toEqual(['i_child_crit', 'i_root_norm']);

    const critical = await getItems({ expiryAlert: 'critical' });
    expect(critical.map((i) => i.id)).toEqual(['i_child_crit']);

    const bySearch = await getItems({ search: '早餐' });
    expect(bySearch.map((i) => i.id)).toEqual(['i_child_crit']);

    const depleted = await getItems({ categoryId: 'cat2', status: 'DEPLETED' });
    expect(depleted.map((i) => i.id)).toEqual(['i_other_dep']);
  });

  it('getDashboardStats 与 getStockLogs 准确统计效期分布、耗尽数与本月消耗丢弃次数', async () => {
    const expiredDate = dayjs().add(-2, 'day').format('YYYY-MM-DD');
    const criticalDate = dayjs().add(5, 'day').format('YYYY-MM-DD');
    const warningDate = dayjs().add(20, 'day').format('YYYY-MM-DD');
    const normalDate = dayjs().add(90, 'day').format('YYYY-MM-DD');

    const i1 = await seedItem({ id: 's_exp', expiryDate: expiredDate });
    await seedItem({ id: 's_crit', expiryDate: criticalDate });
    await seedItem({ id: 's_warn', expiryDate: warningDate });
    await seedItem({ id: 's_norm', expiryDate: normalDate });
    const iDep = await seedItem({ id: 's_dep', quantity: 0, status: 'DEPLETED', expiryDate: expiredDate });
    const iNoExp = await seedItem({ id: 's_noexp', quantity: 1 });

    await consume({ itemId: i1, quantity: 1, user: USER });
    await discard({ itemId: i1, quantity: 1, user: USER });
    await adjust({ itemId: iDep, quantity: 0, user: USER }); // 未变数量，不产日志
    await restock({ itemId: iNoExp, quantity: 1, user: USER }); // RESTOCK 不计入本月消耗

    const stats = await getDashboardStats(TODAY);
    expect(stats).toEqual({
      totalItems: 5, // 4 个效期物品 + 1 个无效期物品，不含 DEPLETED
      depletedItems: 1,
      expiredCount: 1, // DEPLETED 的 s_dep 不计入过期预警
      criticalCount: 1,
      warningCount: 1,
      monthlyConsumption: 2,
    });

    const logs = await getStockLogs(10, i1);
    expect(logs).toHaveLength(2);
    expect(logs.map((l) => l.type).sort()).toEqual(['CONSUME', 'DISCARD']);
  });
});
