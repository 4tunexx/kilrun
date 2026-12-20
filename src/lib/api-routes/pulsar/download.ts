import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Sends players to the Pulsar installer (PULSAR_DOWNLOAD_URL, else /downloads/Kilrun-Pulsar-Setup.exe). */
export async function GET(req: NextRequest) {
  const url = (process.env.PULSAR_DOWNLOAD_URL || '').trim();
  if (url) return NextResponse.redirect(url);
  return NextResponse.redirect(new URL('/downloads/Kilrun-Pulsar-Setup.exe', req.nextUrl.origin));
}
