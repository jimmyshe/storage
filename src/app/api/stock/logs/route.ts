import { NextRequest, NextResponse } from 'next/server';
import { getStockLogs } from '@/lib/ledger';

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const limit = searchParams.get('limit') ? Number(searchParams.get('limit')) : 100;
  const itemId = searchParams.get('itemId') || undefined;

  const logs = await getStockLogs(limit, itemId);
  return NextResponse.json({ logs });
}
