import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import { drizzle } from 'drizzle-orm/d1';
import { eq } from 'drizzle-orm';
import * as schema from '@/db/schema';
import { adjust, consume, discard, markOpened, markUnopened, restock, revoke } from '@/lib/ledger';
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
