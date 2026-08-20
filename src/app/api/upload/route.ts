import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { getCfEnv } from '@/lib/cf';

export async function POST(req: NextRequest) {
  try {
    const user = await getCurrentUser(req);
    if (!user) {
      return NextResponse.json({ error: '未登录或登录已失效' }, { status: 401 });
    }

    const formData = await req.formData();
    const files = formData.getAll('files') as File[];
    const singleFile = formData.get('file') as File | null;

    const allFiles = files.length > 0 ? files : singleFile ? [singleFile] : [];

    if (allFiles.length === 0) {
      return NextResponse.json({ error: '未选择任何图片' }, { status: 400 });
    }

    const env = getCfEnv();
    const urls: string[] = [];

    for (const file of allFiles) {
      const bytes = await file.arrayBuffer();

      // Generate clean unique filename
      const extMatch = (file.name || '').match(/\.([a-zA-Z0-9]+)$/);
      const cleanExt = extMatch ? `.${extMatch[1].toLowerCase()}` : '.jpg';
      const uniqueName = `img_${Date.now()}_${Math.random().toString(36).substring(2, 8)}${cleanExt}`;

      let contentType = file.type || 'image/jpeg';
      if (cleanExt.toLowerCase() === '.png') contentType = 'image/png';
      else if (cleanExt.toLowerCase() === '.webp') contentType = 'image/webp';
      else if (cleanExt.toLowerCase() === '.gif') contentType = 'image/gif';
      else if (cleanExt.toLowerCase() === '.svg') contentType = 'image/svg+xml';

      if (env.BUCKET && typeof env.BUCKET.put === 'function') {
        await env.BUCKET.put(uniqueName, bytes, {
          httpMetadata: {
            contentType,
          },
        });
      } else {
        console.warn('R2 BUCKET binding not available, skipped saving to R2');
      }

      urls.push(`/api/images/${uniqueName}`);
    }

    return NextResponse.json({
      success: true,
      urls,
      url: urls[0],
    });
  } catch (error: any) {
    console.error('Image upload failed:', error);
    return NextResponse.json({ error: error.message || '图片上传失败' }, { status: 500 });
  }
}
