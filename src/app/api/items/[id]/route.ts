import { getItemById, updateItem, deleteItem } from '@/lib/ledger';
import { ApiError, withApiError, withMember } from '@/lib/auth';

export const GET = withApiError<{ id: string }>(async (_req, { params }) => {
  const item = await getItemById(params.id);
  if (!item) {
    throw new ApiError('物品不存在', 404);
  }
  return { item };
});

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
