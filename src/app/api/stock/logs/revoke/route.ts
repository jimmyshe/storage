import { revoke } from '@/lib/ledger';
import { withMember, ApiError } from '@/lib/auth';

export const POST = withMember(async (req) => {
  const body = (await req.json()) as any;
  const { logId } = body;

  if (!logId) {
    throw new ApiError('请指定要撤销的流水 ID', 400);
  }

  const result = await revoke({ logId: String(logId) });

  return {
    success: true,
    item: result.item,
    restoredQuantity: result.restoredQuantity,
  };
});
