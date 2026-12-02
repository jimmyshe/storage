import { NextRequest, NextResponse } from 'next/server';
import { ApiError } from '@/lib/errors';
import { readImage } from '@/lib/images';

export async function GET(
  req: NextRequest,
  { params }: { params: { filename: string } }
) {
  try {
    const image = await readImage(params.filename);

    const headers = new Headers();
    headers.set('Content-Type', image.contentType);
    headers.set('etag', image.etag);
    headers.set('Cache-Control', 'public, max-age=31536000, immutable');
    if (!image.safeInline) {
      headers.set('Content-Disposition', 'attachment');
    }

    return new NextResponse(image.body as unknown as BodyInit, {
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
