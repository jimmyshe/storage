import { getStockLogs } from '@/lib/ledger';
import { withApiError } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export const GET = withApiError(async (req) => {
  const { searchParams } = new URL(req.url);
  const limit = searchParams.get('limit') ? Number(searchParams.get('limit')) : 100;
  const itemId = searchParams.get('itemId') || undefined;

  const logs = await getStockLogs(limit, itemId);
  return { logs };
});
