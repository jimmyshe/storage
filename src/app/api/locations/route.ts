import { NextRequest, NextResponse } from 'next/server';
import { getAllLocations, getLocationTree, createLocation } from '@/lib/db';
import { getCurrentUser } from '@/lib/auth';

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const tree = searchParams.get('tree') === 'true';

  if (tree) {
    const locations = await getLocationTree();
    return NextResponse.json({ locations });
  }

  const locations = await getAllLocations();
  return NextResponse.json({ locations });
}

export async function POST(req: NextRequest) {
  try {
    const user = await getCurrentUser(req);
    if (!user) {
      return NextResponse.json({ error: '未登录' }, { status: 401 });
    }

    const body = (await req.json()) as any;
    if (!body.name || !body.name.trim()) {
      return NextResponse.json({ error: '位置名称不能为空' }, { status: 400 });
    }

    const created = await createLocation({
      name: body.name,
      parentId: body.parentId || null,
      icon: body.icon,
    });

    return NextResponse.json({ success: true, location: created });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || '创建位置失败' }, { status: 500 });
  }
}
