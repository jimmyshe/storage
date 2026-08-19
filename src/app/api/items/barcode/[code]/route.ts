import { NextRequest, NextResponse } from 'next/server';
import { getItemByBarcode } from '@/lib/db';

export async function GET(
  req: NextRequest,
  { params }: { params: { code: string } }
) {
  const barcode = decodeURIComponent(params.code);
  const item = getItemByBarcode(barcode);

  if (!item) {
    return NextResponse.json({ found: false, item: null });
  }

  return NextResponse.json({ found: true, item });
}
