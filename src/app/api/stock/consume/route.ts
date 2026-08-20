import { NextRequest, NextResponse } from 'next/server';
import { performConsume } from '@/lib/db';
import { getCurrentUser } from '@/lib/auth';

export async function POST(req: NextRequest) {
  try {
    const user = await getCurrentUser(req);
    if (!user) {
      return NextResponse.json({ error: '未登录' }, { status: 401 });
    }

    const body = (await req.json()) as any;
    const { itemId, quantity, type, reason, logId } = body;

    if (!itemId) {
      return NextResponse.json({ error: '请指定操作物品' }, { status: 400 });
    }

    const deductQty = Number(quantity);
    if (isNaN(deductQty) || deductQty <= 0) {
      return NextResponse.json({ error: '扣减数量必须大于 0' }, { status: 400 });
    }

    const consumeType = type === 'DISCARD' ? 'DISCARD' : 'CONSUME';
    const result = await performConsume(
      itemId,
      deductQty,
      consumeType,
      reason || (consumeType === 'DISCARD' ? '过期或损坏丢弃' : '正常日常消耗'),
      user.id,
      user.displayName,
      logId ? String(logId).trim() : undefined
    );

    if (!result.success) {
      return NextResponse.json({ error: result.error || '操作失败' }, { status: 400 });
    }

    return NextResponse.json({ success: true, item: result.item, logId: result.logId });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || '消耗操作异常' }, { status: 500 });
  }
}
