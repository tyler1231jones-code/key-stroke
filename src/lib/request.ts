// The checks every POST endpoint on the Worker makes before it trusts a
// request: JSON only, from this site's own pages only, a body read with a
// cap whatever Content-Length says, and a rate-limit key that an IPv6 visitor
// cannot dodge by stepping through their own addresses. Used by the one-box
// quiz (src/quiz/handler.ts), the classic quiz and the client forms
// (src/worker.ts, src/onboarding/endpoint.ts). Runs on the Worker only.

/** A JSON reply that is never cached and never sniffed as anything else. */
export const json = (body: unknown, status = 200, extra: Record<string, string> = {}): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...extra },
  });

/** The request says its body is JSON. */
export const isJson = (request: Request): boolean => /^application\/json\s*(;|$)/i.test(request.headers.get('content-type') ?? '');

/**
 * Only this site's own pages: scheme, host and port. Browsers send Origin on
 * every POST, and Sec-Fetch-Site where they support it. A missing, `null` or
 * malformed Origin is refused, never thrown on.
 */
export function sameOrigin(request: Request): boolean {
  const origin = request.headers.get('origin');
  if (!origin) return false;
  let from: string;
  try {
    from = new URL(origin).origin;
  } catch {
    return false;
  }
  if (from !== new URL(request.url).origin) return false;
  const site = request.headers.get('sec-fetch-site');
  return site === null || site === 'same-origin';
}

export type Body = { ok: true; text: string } | { ok: false; why: 'too-large' | 'unreadable' };

/**
 * The body as text. Refused past `max` bytes whatever Content-Length says
 * (stops reading there), and refused, never thrown, if the stream breaks.
 */
export async function readCapped(request: Request, max: number): Promise<Body> {
  if (!request.body) return { ok: true, text: '' };
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > max) {
        await reader.cancel().catch(() => undefined);
        return { ok: false, why: 'too-large' };
      }
      chunks.push(value);
    }
  } catch {
    return { ok: false, why: 'unreadable' };
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    all.set(c, at);
    at += c.byteLength;
  }
  return { ok: true, text: new TextDecoder().decode(all) };
}

/**
 * The rate-limit key for a visitor's address, under a scope ("quiz" is shared
 * by both quizzes). An IPv6 address counts by its /64, the block one
 * connection is usually given, so stepping through the addresses in it does
 * not give a fresh allowance.
 */
export function rateKey(ip: string | null, scope = 'quiz'): string {
  if (!ip) return `${scope}:unknown`;
  if (!ip.includes(':')) return `${scope}:${ip}`;
  // An IPv4 address written as IPv6 (::ffff:203.0.113.9) counts as the IPv4 address.
  const mapped = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
  if (mapped) return `${scope}:${mapped[1]}`;
  const [head, tail = ''] = ip.toLowerCase().split('::');
  const front = head ? head.split(':') : [];
  const back = tail ? tail.split(':') : [];
  const groups = ip.includes('::') ? [...front, ...Array(Math.max(0, 8 - front.length - back.length)).fill('0'), ...back] : front;
  return `${scope}:${groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, '') || '0').join(':')}::/64`;
}
