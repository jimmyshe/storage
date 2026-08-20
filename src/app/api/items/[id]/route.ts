import { NextRequest, NextResponse } from 'next/server';
import { getItemById, updateItem, deleteItem } from '@/lib/db';
import { getCurrentUser } from '@/lib/auth';

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const item = await getItemById(params.id);
  if (!item) {
    return NextResponse.json({ error: '物品不存在' }, { status: 404 });
  }
  return NextResponse.json({ item });
}

export async function PUT(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const user = await getCurrentUser(req);
    if (!user) {
      return NextResponse.json({ error: '未登录' }, { status: 401 });
    }

    const body = (await req.json()) as any;
    const updated = await updateItem(
      params.id,
      {
        name: body.name,
        categoryId: body.categoryId,
        locationId: body.locationId,
        quantity: body.quantity !== undefined ? Number(body.quantity) : undefined,
        unit: body.unit,
        images: body.images,
        productionDate: body.productionDate,
        expiryDate: body.expiryDate,
        paoDays: body.paoDays !== undefined ? (body.paoDays !== null && body.paoDays !== '' ? Number(body.paoDays) : null) : undefined,
        openedAt: body.openedAt !== undefined ? body.openedAt : undefined,
        price: body.price !== undefined && body.price !== null && body.price !== '' ? Number(body.price) : null,
        notes: body.notes,
        status: body.status,
      },
      user.id,
      user.displayName
    );

    if (!updated) {
      return NextResponse.json({ error: '物品不存在' }, { status: 404 });
    }

    return NextResponse.json({ success: true, item: updated });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || '更新物品失败' }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const user = await getCurrentUser(req);
    if (!user) {
      return NextResponse.json({ error: '未登录' }, { status: 401 });
    }

    await deleteItem(params.id);
    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || '删除物品失败' }, { status: 500 });
  }
}
