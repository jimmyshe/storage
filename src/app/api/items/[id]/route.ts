import { NextRequest, NextResponse } from 'next/server';
import { getItemById, updateItem, deleteItem } from '@/lib/db';
import { withMember, ApiError } from '@/lib/auth';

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

export const PUT = withMember<{ id: string }>(async (req, { user, params }) => {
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
    throw new ApiError('物品不存在', 404);
  }

  return { success: true, item: updated };
});

export const DELETE = withMember<{ id: string }>(async (req, { params }) => {
  await deleteItem(params.id);
  return { success: true };
});

