import { withMember } from '@/lib/auth';
import { ApiError } from '@/lib/errors';
import { recognizeItemPhotos } from '@/lib/photoRecognition';

export const POST = withMember(async (req) => {
  const body = await req.json().catch(() => null);
  if (!body) throw new ApiError('请求格式无效', 400);

  return { suggestion: await recognizeItemPhotos(body.images) };
});
