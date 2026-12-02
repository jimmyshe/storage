import { NextRequest, NextResponse } from 'next/server';
import { getItems, inbound, getDashboardStats } from '@/lib/ledger';
import { withMember } from '@/lib/auth';
import dayjs from 'dayjs';

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const includeStats = searchParams.get('stats') === 'true';
  const categoryId = searchParams.get('categoryId') || undefined;
  const locationId = searchParams.get('locationId') || undefined;
  const search = searchParams.get('search') || undefined;
  const status = (searchParams.get('status') as any) || undefined;
  const expiryAlert = (searchParams.get('expiryAlert') as any) || undefined;

  const today = dayjs().format('YYYY-MM-DD');

  const [items, stats] = await Promise.all([
    getItems({
      categoryId,
      locationId,
      search,
      status,
      expiryAlert,
    }),
    includeStats ? getDashboardStats(today) : Promise.resolve(null),
  ]);

  return NextResponse.json({ items, stats });
}

export const POST = withMember(async (req, { user }) => {
  const body = (await req.json()) as any;

  const newItem = await inbound({
    id: body.id,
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
    user: { id: user.id, displayName: user.displayName },
  });

  return { success: true, item: newItem };
});
