import { NextResponse } from 'next/server';
import { getAllCategories, createCategory } from '@/lib/db';
import { withMember, ApiError } from '@/lib/auth';

export async function GET() {
  const categories = await getAllCategories();
  return NextResponse.json({ categories });
}

export const POST = withMember(async (req) => {
  const body = (await req.json()) as any;
  if (!body.name || !body.name.trim()) {
    throw new ApiError('分类名称不能为空', 400);
  }

  const created = await createCategory({
    name: body.name,
    icon: body.icon,
    color: body.color,
  });

  return { success: true, category: created };
});

