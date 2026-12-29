import { NextRequest, NextResponse } from 'next/server';
import { MAX_READS, pack, type ReadAnswer, type ReadCall } from '@/lib/reads/wire';

/**
 * Next runs server actions one after another, so a page that needs ten things waited for ten
 * round trips. This runs them side by side in one. Each read checks who is asking by itself,
 * exactly as it does when called as an action.
 */
export async function POST(req: NextRequest) {
  // Same rule as for actions: only our own pages may ask with the visitor's cookies.
  const origin = req.headers.get('origin');
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host');
  let from: string | null = null;
  try {
    from = origin ? new URL(origin).host : null;
  } catch {
    // Not a page of ours.
  }
  if (!from || from !== host) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

  const calls = (await req.json().catch(() => null)) as ReadCall[] | null;
  const valid =
    Array.isArray(calls) &&
    calls.length <= MAX_READS &&
    calls.every((c) => typeof c?.name === 'string' && Array.isArray(c.args));
  if (!valid) return NextResponse.json({ error: 'Bad request' }, { status: 400 });

  const { readers } = await import('@/lib/reads/registry');
  const run = async ({ name, args }: ReadCall): Promise<unknown> => {
    if (!Object.hasOwn(readers, name)) throw new Error(`Unknown read: ${name}`);
    const read = readers[name as keyof typeof readers] as (...a: unknown[]) => Promise<unknown>;
    return pack(await read(...args));
  };

  const line = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(out) {
      await Promise.all(
        calls.map(async (call, i) => {
          let answer: ReadAnswer;
          try {
            answer = { i, ok: true, value: await run(call) };
          } catch (error) {
            console.error(`[reads] ${call.name}`, error);
            // Details stay on the server, as with actions.
            answer = { i, ok: false, error: 'Could not load this. Please try again.' };
          }
          try {
            out.enqueue(line.encode(`${JSON.stringify(answer)}\n`));
          } catch {
            // The visitor left.
          }
        })
      );
      try {
        out.close();
      } catch {
        // Already closed.
      }
    },
  });
  return new Response(body, {
    headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store, no-transform' },
  });
}
