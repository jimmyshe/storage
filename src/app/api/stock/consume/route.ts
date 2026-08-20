import { performConsume } from '@/lib/db';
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

  const consumeType = type === 'DISCARD' ? 'DISCARD' : 'CONSUME';
  const result = await performConsume(
    itemId,
    deductQty,
    consumeType,
    reason || (consumeType === 'DISCARD' ? '过期或损坏丢弃' : '正常日常消耗'),
    user.id,
    user.displayName,
    logId ? String(logId).trim() : undefined
  );

  if (!result.success) {
    throw new ApiError(result.error || '操作失败', 400);
  }

  return { success: true, item: result.item, logId: result.logId };
});

