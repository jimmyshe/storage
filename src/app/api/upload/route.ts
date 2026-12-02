import { withMember } from '@/lib/auth';
import { storeImages } from '@/lib/images';

export const POST = withMember(async (req) => {
  const formData = await req.formData();
  const files = formData.getAll('files') as File[];
  const singleFile = formData.get('file') as File | null;

  const allFiles = files.length > 0 ? files : singleFile ? [singleFile] : [];
  const { urls, url } = await storeImages(allFiles);

  return {
    success: true,
    urls,
    url,
  };
});
