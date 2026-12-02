import { getAllCategories, createCategory } from '@/lib/db';
import { withApiError, withMember } from '@/lib/auth';

export const GET = withApiError(async () => {
  const categories = await getAllCategories();
  return { categories };
});

export const POST = withMember(async (req) => {
  const body = (await req.json()) as any;
  const created = await createCategory({
    name: body.name,
    icon: body.icon,
    color: body.color,
  });

  return { success: true, category: created };
});
