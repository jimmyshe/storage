import { NextRequest, NextResponse } from 'next/server';
import { revokeStockLog } from '@/lib/db';
import { getCurrentUser } from '@/lib/auth';

export async function POST(req: NextRequest) {
  try {
    const user = await getCurrentUser(req);
    if (!user) {
      return NextResponse.json({ error: '未登录' }, { status: 401 });
    }

    const body = (await req.json()) as any;
    const { logId } = body;

    if (!logId) {
      return NextResponse.json({ error: '请指定要撤销的流水 ID' }, { status: 400 });
    }

    const result = await revokeStockLog(logId);
    if (!result.success) {
      return NextResponse.json({ error: result.error || '撤销失败' }, { status: 400 });
    }

    return NextResponse.json({
      success: true,
      item: result.item,
      restoredQuantity: result.restoredQuantity,
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || '撤销操作异常' }, { status: 500 });
  }
}
