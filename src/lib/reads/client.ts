import { MAX_READS, READS_PATH, pack, unpack, type ReadAnswer } from './wire';

type Waiting = {
  name: string;
  args: unknown[];
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
};

let queue: Waiting[] = [];

/** Everything asked for in the same moment (a page opening) goes out as one request. */
export function askServer(name: string, args: unknown[]): Promise<unknown> {
  return new Promise((resolve, reject) => {
    queue.push({ name, args, resolve, reject });
    if (queue.length > 1) return;
    setTimeout(() => {
      const all = queue;
      queue = [];
      for (let i = 0; i < all.length; i += MAX_READS) void send(all.slice(i, i + MAX_READS));
    }, 0);
  });
}

async function send(batch: Waiting[]): Promise<void> {
  const open = new Set(batch);
  const settle = (line: string) => {
    if (!line) return;
    const answer = JSON.parse(line) as ReadAnswer;
    const call = batch[answer.i];
    if (!call) return;
    open.delete(call);
    if (answer.ok) call.resolve(unpack(answer.value));
    else call.reject(new Error(answer.error));
  };
  try {
    const res = await fetch(READS_PATH, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
      body: JSON.stringify(batch.map(({ name, args }) => ({ name, args: pack(args) }))),
    });
    if (!res.ok || !res.body) throw new Error(`Could not load (${res.status}).`);
    // Answers are used as they come in: a slow one holds up nothing but itself.
    const reader = res.body.getReader();
    const text = new TextDecoder();
    let rest = '';
    for (;;) {
      const { done, value } = await reader.read();
      rest += done ? text.decode() : text.decode(value, { stream: true });
      const lines = rest.split('\n');
      rest = done ? '' : lines.pop()!;
      lines.forEach(settle);
      if (done) break;
    }
    throw new Error('The connection closed before everything was loaded.');
  } catch (error) {
    for (const call of open) call.reject(error instanceof Error ? error : new Error(String(error)));
  }
}
