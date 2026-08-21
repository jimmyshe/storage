import { NextRequest, NextResponse } from 'next/server';
import { getBucket } from '@/lib/cf';
import { ApiError } from '@/lib/errors';
import { extractImageKey } from '@/lib/images';

export async function GET(
  req: NextRequest,
  { params }: { params: { filename: string } }
) {
  try {
    const safeFilename = extractImageKey(params.filename);
    if (!safeFilename) {
      return new NextResponse('Invalid filename', { status: 400 });
    }

    const bucket = getBucket();

    const object = await bucket.get(safeFilename);
    if (!object) {
      return new NextResponse('Image not found', { status: 404 });
    }

    const headers = new Headers();
    if (object.httpMetadata?.contentType) {
      headers.set('Content-Type', object.httpMetadata.contentType);
    } else {
      const extMatch = safeFilename.match(/\.([a-zA-Z0-9]+)$/);
      const ext = extMatch ? `.${extMatch[1].toLowerCase()}` : '';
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
    if (error instanceof ApiError) {
      return new NextResponse(error.message, { status: error.status });
    }
    console.error('Failed to serve image from R2:', error);
    return new NextResponse('Internal Error', { status: 500 });
  }
}


