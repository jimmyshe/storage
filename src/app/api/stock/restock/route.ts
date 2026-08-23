import { restock } from '@/lib/ledger';
import { withMember, ApiError } from '@/lib/auth';

export const POST = withMember(async (req, { user }) => {
  const body = (await req.json()) as any;
  const { itemId, quantity, reason, logId } = body;

  if (!itemId) {
    throw new ApiError('请指定操作物品', 400);
  }

  const restockQty = Number(quantity);
  if (isNaN(restockQty) || restockQty <= 0) {
    throw new ApiError('补货数量必须大于 0', 400);
  }

  const result = await restock({
    itemId,
    quantity: restockQty,
    reason: reason || undefined,
    user: { id: user.id, displayName: user.displayName },
    logId: logId ? String(logId).trim() : undefined,
  });

  return { success: true, item: result.item, logId: result.logId };
});
