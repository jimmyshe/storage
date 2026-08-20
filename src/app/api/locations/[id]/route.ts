import { deleteLocation } from '@/lib/db';
import { withMember, ApiError } from '@/lib/auth';

export const DELETE = withMember<{ id: string }>(async (req, { params }) => {
  try {
    await deleteLocation(params.id);
    return { success: true };
  } catch (error: any) {
    throw new ApiError(error.message || '删除位置失败', 400);
  }
});

