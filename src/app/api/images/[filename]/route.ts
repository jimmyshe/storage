import { NextRequest, NextResponse } from 'next/server';
import path from 'path';
import { getCfEnv } from '@/lib/cf';
import { getCurrentUser } from '@/lib/auth';

export async function GET(
  req: NextRequest,
  { params }: { params: { filename: string } }
) {
  try {
    const filename = params.filename;
    const safeFilename = path.basename(filename);
    const env = getCfEnv();

    if (!env.BUCKET || typeof env.BUCKET.get !== 'function') {
      return new NextResponse('R2 Storage unavailable', { status: 503 });
    }

    const object = await env.BUCKET.get(safeFilename);
    if (!object) {
      return new NextResponse('Image not found', { status: 404 });
    }

    const headers = new Headers();
    if (object.httpMetadata?.contentType) {
      headers.set('Content-Type', object.httpMetadata.contentType);
    } else {
      const ext = path.extname(safeFilename).toLowerCase();
      let contentType = 'image/jpeg';
      if (ext === '.png') contentType = 'image/png';
      else if (ext === '.webp') contentType = 'image/webp';
      else if (ext === '.gif') contentType = 'image/gif';
      else if (ext === '.svg') contentType = 'image/svg+xml';
      headers.set('Content-Type', contentType);
    }

    headers.set('etag', object.httpEtag);
    headers.set('Cache-Control', 'public, max-age=31536000, immutable');

    return new NextResponse(object.body as unknown as BodyInit, {
      status: 200,
      headers,
    });
  } catch (error) {
    console.error('Failed to serve image from R2:', error);
    return new NextResponse('Internal Error', { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: { filename: string } }
) {
  try {
    const user = await getCurrentUser(req);
    if (!user) {
      return NextResponse.json({ error: '未登录或登录已失效' }, { status: 401 });
    }

    const filename = params.filename;
    const safeFilename = path.basename(filename);
    const env = getCfEnv();

    if (!env.BUCKET || typeof env.BUCKET.delete !== 'function') {
      return NextResponse.json({ error: 'R2 Storage unavailable' }, { status: 503 });
    }

    await env.BUCKET.delete(safeFilename);
    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('Failed to delete image from R2:', error);
    return NextResponse.json({ error: error.message || '删除图片失败' }, { status: 500 });
  }
}

