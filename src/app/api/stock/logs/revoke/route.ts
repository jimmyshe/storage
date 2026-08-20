import { revokeStockLog } from '@/lib/db';
import { withMember, ApiError } from '@/lib/auth';

export const POST = withMember(async (req) => {
  const body = (await req.json()) as any;
  const { logId } = body;

  if (!logId) {
    throw new ApiError('请指定要撤销的流水 ID', 400);
  }

  const result = await revokeStockLog(logId);
  if (!result.success) {
    throw new ApiError(result.error || '撤销失败', 400);
  }

  return {
    success: true,
    item: result.item,
    restoredQuantity: result.restoredQuantity,
  };
});

