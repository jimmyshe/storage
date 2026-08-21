import { consume, discard } from '@/lib/ledger';
import { withMember, ApiError } from '@/lib/auth';

export const POST = withMember(async (req, { user }) => {
  const body = (await req.json()) as any;
  const { itemId, quantity, type, reason, logId } = body;

  if (!itemId) {
    throw new ApiError('请指定操作物品', 400);
  }

  const deductQty = Number(quantity);
  if (isNaN(deductQty) || deductQty <= 0) {
    throw new ApiError('扣减数量必须大于 0', 400);
  }

  const action = type === 'DISCARD' ? discard : consume;
  const result = await action({
    itemId,
    quantity: deductQty,
    reason: reason || undefined,
    user: { id: user.id, displayName: user.displayName },
    logId: logId ? String(logId).trim() : undefined,
  });

  return { success: true, item: result.item, logId: result.logId };
});
