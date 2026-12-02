import { getAllLocations, getLocationTree, createLocation } from '@/lib/locations';
import { withApiError, withMember } from '@/lib/auth';

export const GET = withApiError(async (req) => {
  const { searchParams } = new URL(req.url);
  const tree = searchParams.get('tree') === 'true';

  const locations = tree ? await getLocationTree() : await getAllLocations();
  return { locations };
});

export const POST = withMember(async (req) => {
  const body = (await req.json()) as any;
  const created = await createLocation({
    name: body.name,
    parentId: body.parentId || null,
    icon: body.icon,
  });

  return { success: true, location: created };
});
