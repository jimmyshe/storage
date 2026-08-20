import { NextRequest, NextResponse } from 'next/server';
import { toggleItemOpened } from '@/lib/db';
import { getCurrentUser } from '@/lib/auth';

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const user = await getCurrentUser(req);
    if (!user) {
      return NextResponse.json({ error: '未登录' }, { status: 401 });
    }

    const body = (await req.json()) as any;
    const opened = Boolean(body.opened);
    const openedAt = body.openedAt || undefined;

    const updated = await toggleItemOpened(params.id, opened, openedAt);
    if (!updated) {
      return NextResponse.json({ error: '物品不存在' }, { status: 404 });
    }

    return NextResponse.json({ success: true, item: updated });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || '标记开封状态失败' }, { status: 500 });
  }
}