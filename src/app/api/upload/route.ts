import { NextRequest, NextResponse } from 'next/server';
import path from 'path';
import fs from 'fs';
import { getCurrentUser } from '@/lib/auth';

const UPLOAD_DIR = path.join(process.cwd(), 'data', 'uploads');

if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

export async function POST(req: NextRequest) {
  try {
    const user = await getCurrentUser();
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

    const urls: string[] = [];

    for (const file of allFiles) {
      const bytes = await file.arrayBuffer();
      const buffer = Buffer.from(bytes);

      // Generate filename
      const ext = path.extname(file.name) || '.jpg';
      const cleanExt = ext.startsWith('.') ? ext : `.${ext}`;
      const uniqueName = `img_${Date.now()}_${Math.random().toString(36).substring(2, 8)}${cleanExt}`;
      const filePath = path.join(UPLOAD_DIR, uniqueName);

      fs.writeFileSync(filePath, buffer);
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
