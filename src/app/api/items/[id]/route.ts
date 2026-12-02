import { NextRequest, NextResponse } from 'next/server';
import { getItemById, updateItem, deleteItem } from '@/lib/ledger';
import { withMember } from '@/lib/auth';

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

  const updated = await updateItem({
    itemId: params.id,
    user: { id: user.id, displayName: user.displayName },
    name: body.name,
    categoryId: body.categoryId,
    locationId: body.locationId,
    quantity: body.quantity,
    unit: body.unit,
    images: body.images,
    productionDate: body.productionDate,
    expiryDate: body.expiryDate,
    paoDays: body.paoDays,
    openedAt: body.openedAt,
    price: body.price,
    notes: body.notes,
    reason: body.reason,
  });

  return { success: true, item: updated };
});

export const DELETE = withMember<{ id: string }>(async (req, { params }) => {
  await deleteItem({ itemId: params.id });
  return { success: true };
});
