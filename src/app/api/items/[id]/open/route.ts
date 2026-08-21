import { markOpened, markUnopened } from '@/lib/ledger';
import { withMember } from '@/lib/auth';

export const POST = withMember<{ id: string }>(async (req, { params }) => {
  const body = (await req.json()) as any;

  const item = Boolean(body.opened)
    ? await markOpened({ itemId: params.id, openedAt: body.openedAt || undefined })
    : await markUnopened({ itemId: params.id });

  return { success: true, item };
});
