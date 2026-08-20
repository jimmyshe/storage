import { NextRequest, NextResponse } from 'next/server';
import { getItems, createItem, getDashboardStats } from '@/lib/db';
import { getCurrentUser } from '@/lib/auth';
import dayjs from 'dayjs';

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const includeStats = searchParams.get('stats') === 'true';
  const categoryId = searchParams.get('categoryId') || undefined;
  const locationId = searchParams.get('locationId') || undefined;
  const search = searchParams.get('search') || undefined;
  const status = (searchParams.get('status') as any) || undefined;
  const expiryAlert = (searchParams.get('expiryAlert') as any) || undefined;

  const today = dayjs().format('YYYY-MM-DD');

  const items = await getItems({
    categoryId,
    locationId,
    search,
    status,
    expiryAlert,
    todayDate: today,
  });

  let stats = null;
  if (includeStats) {
    stats = await getDashboardStats(today);
  }

  return NextResponse.json({ items, stats });
}

export async function POST(req: NextRequest) {
  try {
    const user = await getCurrentUser(req);
    if (!user) {
      return NextResponse.json({ error: '未登录，请先选择家庭成员' }, { status: 401 });
    }

    const body = (await req.json()) as any;

    if (!body.name || !body.name.trim()) {
      return NextResponse.json({ error: '物品名称不能为空' }, { status: 400 });
    }
    if (!body.categoryId) {
      return NextResponse.json({ error: '请选择物品分类' }, { status: 400 });
    }
    if (!body.locationId) {
      return NextResponse.json({ error: '请选择存放位置' }, { status: 400 });
    }

    const quantity = Number(body.quantity);
    if (isNaN(quantity) || quantity <= 0) {
      return NextResponse.json({ error: '入库数量必须大于 0' }, { status: 400 });
    }

    const newItem = await createItem({
      id: body.id ? String(body.id).trim() : undefined,
      name: body.name.trim(),
      categoryId: body.categoryId,
      locationId: body.locationId,
      quantity,
      unit: body.unit ? body.unit.trim() : '件',
      images: Array.isArray(body.images) ? body.images : [],
      productionDate: body.productionDate || null,
      expiryDate: body.expiryDate || null,
      paoDays: body.paoDays !== undefined && body.paoDays !== null && body.paoDays !== '' ? Number(body.paoDays) : null,
      openedAt: body.openedAt || null,
      price: body.price !== undefined && body.price !== null && body.price !== '' ? Number(body.price) : null,
      notes: body.notes ? body.notes.trim() : null,
      userId: user.id,
      userName: user.displayName,
    });

    return NextResponse.json({ success: true, item: newItem });
  } catch (error: any) {
    console.error('Create item error:', error);
    return NextResponse.json({ error: error.message || '物品入库失败' }, { status: 500 });
  }
}
