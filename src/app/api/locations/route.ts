import { NextRequest, NextResponse } from 'next/server';
import { getAllLocations, getLocationTree, createLocation } from '@/lib/db';
import { withMember, ApiError } from '@/lib/auth';

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const tree = searchParams.get('tree') === 'true';

  if (tree) {
    const locations = await getLocationTree();
    return NextResponse.json({ locations });
  }

  const locations = await getAllLocations();
  return NextResponse.json({ locations });
}

export const POST = withMember(async (req) => {
  const body = (await req.json()) as any;
  if (!body.name || !body.name.trim()) {
    throw new ApiError('位置名称不能为空', 400);
  }

  const created = await createLocation({
    name: body.name,
    parentId: body.parentId || null,
    icon: body.icon,
  });

  return { success: true, location: created };
});

