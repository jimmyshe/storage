import { deleteLocation } from '@/lib/locations';
import { withMember } from '@/lib/auth';

export const DELETE = withMember<{ id: string }>(async (_req, { params }) => {
  await deleteLocation(params.id);
  return { success: true };
});
