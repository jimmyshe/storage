import { NextRequest, NextResponse } from 'next/server';
import { deleteLocation } from '@/lib/db';
import { getCurrentUser } from '@/lib/auth';

export async function DELETE(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const user = await getCurrentUser(req);
    if (!user) {
      return NextResponse.json({ error: '未登录' }, { status: 401 });
    }

    await deleteLocation(params.id);
    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || '删除位置失败' }, { status: 400 });
  }
}
