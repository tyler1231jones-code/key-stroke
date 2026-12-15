// POST /api/client: open a sealed client form for its passcode.
//
// A wrong passcode and an unknown id get the same answer, in about the same
// time, so the reply says nothing about which forms exist. Nothing about the
// request is logged: not the id, not what was typed.
//
// Before anything is opened, the request must be JSON, from this site's own
// pages (scheme, host and port), no larger than 1 KB however it is sent, and
// within the visitor's allowance (five tries a minute; an IPv6 visitor counts
// by their /64). Anything malformed is refused with a 4xx, never a crash.
import { open, passcodeMatches, type Sealed } from './sealed';
import { isJson, json, rateKey, readCapped, sameOrigin } from '../lib/request';

export interface ClientEnv {
  ONBOARD_KEY?: string;
  ONBOARD_PASSCODES?: string;
  ONBOARD_LIMIT?: { limit(options: { key: string }): Promise<{ success: boolean }> };
}

/** An id and a passcode, as JSON, fit easily in this. */
export const MAX_CLIENT_BODY = 1024;

export async function clientForm(request: Request, env: ClientEnv, forms: Record<string, Sealed>): Promise<Response> {
  // 1. The request itself, before anything about the forms is looked at.
  if (request.method !== 'POST') return json({ error: 'method' }, 405, { allow: 'POST' });
  if (!isJson(request)) return json({ error: 'bad-request' }, 415);
  if (!sameOrigin(request)) return json({ error: 'forbidden' }, 403);
  if (Number(request.headers.get('content-length') ?? 0) > MAX_CLIENT_BODY) return json({ error: 'too-large' }, 413);

  // 2. The Worker's own settings.
  let passcodes: unknown = null;
  try {
    passcodes = JSON.parse(env.ONBOARD_PASSCODES ?? '{}');
  } catch {
    console.error('ONBOARD_PASSCODES is not valid JSON.');
  }
  if (!env.ONBOARD_KEY || !passcodes || typeof passcodes !== 'object' || Array.isArray(passcodes)) return json({ error: 'not-configured' }, 503);

  // 3. The visitor's allowance.
  const ip = request.headers.get('cf-connecting-ip');
  if (env.ONBOARD_LIMIT && !(await env.ONBOARD_LIMIT.limit({ key: rateKey(ip, 'client') })).success) {
    return json({ error: 'slow-down' }, 429, { 'retry-after': '60' });
  }

  // 4. The body: an object with a well-formed id and a passcode.
  const read = await readCapped(request, MAX_CLIENT_BODY);
  if (!read.ok) return read.why === 'too-large' ? json({ error: 'too-large' }, 413) : json({ error: 'bad-request' }, 400);
  let body: unknown;
  try {
    body = JSON.parse(read.text);
  } catch {
    return json({ error: 'bad-request' }, 400);
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return json({ error: 'bad-request' }, 400);
  const { id, passcode } = body as { id?: unknown; passcode?: unknown };
  if (typeof id !== 'string' || !/^[a-z0-9-]{6,64}$/.test(id) || typeof passcode !== 'string' || passcode.length > 200) return json({ error: 'bad-request' }, 400);

  // 5. The form. Always compare, even with nothing to compare against, so timing tells nothing.
  const stored = passcodes as Record<string, unknown>;
  const sealed = Object.hasOwn(forms, id) ? forms[id] : undefined;
  const expected = Object.hasOwn(stored, id) && typeof stored[id] === 'string' ? (stored[id] as string) : '';
  const matches = await passcodeMatches(passcode, expected || '\u0000no form');
  if (!sealed || !expected || !matches) return json({ error: 'no-match' }, 403);
  try {
    return json({ form: JSON.parse(await open(sealed, env.ONBOARD_KEY)) });
  } catch {
    console.error('A client form would not open with ONBOARD_KEY. Was it sealed with a different key?');
    return json({ error: 'not-configured' }, 503);
  }
}
