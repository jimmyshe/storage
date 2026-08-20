import { toggleItemOpened } from '@/lib/db';
import { withMember, ApiError } from '@/lib/auth';

export const POST = withMember<{ id: string }>(async (req, { params }) => {
  const body = (await req.json()) as any;
  const opened = Boolean(body.opened);
  const openedAt = body.openedAt || undefined;

  const updated = await toggleItemOpened(params.id, opened, openedAt);
  if (!updated) {
    throw new ApiError('物品不存在', 404);
  }

  return { success: true, item: updated };
});