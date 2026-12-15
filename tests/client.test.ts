// Unit tests for POST /api/client (src/onboarding/endpoint.ts): the request
// checks, the rate limit, and opening a form only for its passcode. The form
// here is sealed under a throwaway key made for the test; no real client
// form, key or passcode is used.
// Run with `npm test` (tools/test.mjs bundles this with esbuild for node:test).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { clientForm, MAX_CLIENT_BODY, type ClientEnv } from '../src/onboarding/endpoint';
import { newKey, seal, type Sealed } from '../src/onboarding/sealed';
import { rateKey } from '../src/lib/request';

const URL_ = 'https://key-stroke.com.au/api/client';
const ID = 'test-form-0001';
const PASSCODE = 'paper lantern orbit';
const FORM = { name: 'Test form', fields: [] };

async function setup(extra: Partial<ClientEnv> = {}) {
  const key = newKey();
  const forms: Record<string, Sealed> = { [ID]: await seal(ID, JSON.stringify(FORM), key) };
  const keys: string[] = [];
  let allow = true;
  const env: ClientEnv = {
    ONBOARD_KEY: key,
    ONBOARD_PASSCODES: JSON.stringify({ [ID]: PASSCODE }),
    ONBOARD_LIMIT: { limit: async ({ key: k }) => (keys.push(k), { success: allow }) },
    ...extra,
  };
  return { env, forms, keys, block: () => (allow = false) };
}

const post = (body: BodyInit | null, headers: Record<string, string> = {}, method = 'POST') =>
  new Request(URL_, {
    method,
    headers: { 'content-type': 'application/json', origin: 'https://key-stroke.com.au', 'sec-fetch-site': 'same-origin', 'cf-connecting-ip': '203.0.113.9', ...headers },
    body: method === 'GET' ? null : body,
  });
const ask = (id: string, passcode: string, headers: Record<string, string> = {}) => post(JSON.stringify({ id, passcode }), headers);

/** A body that sends "{" and then breaks, as a dropped connection would. */
function broken(): ReadableStream<Uint8Array> {
  let sent = false;
  return new ReadableStream<Uint8Array>({
    pull(c) {
      if (sent) return c.error(new Error('connection reset'));
      sent = true;
      c.enqueue(new TextEncoder().encode('{'));
    },
  });
}
const streamed = (body: ReadableStream<Uint8Array>, headers: Record<string, string> = {}) =>
  new Request(URL_, { method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://key-stroke.com.au', 'cf-connecting-ip': '203.0.113.9', ...headers }, body, duplex: 'half' } as RequestInit);

describe('clientForm: opening a form', () => {
  it('opens the form for its passcode, ignoring capitals, spaces and dashes', async () => {
    const { env, forms } = await setup();
    for (const typed of [PASSCODE, 'PAPER-LANTERN-ORBIT', 'paperlanternorbit']) {
      const res = await clientForm(ask(ID, typed), env, forms);
      assert.equal(res.status, 200, typed);
      assert.deepEqual(((await res.json()) as { form: unknown }).form, FORM);
      assert.equal(res.headers.get('cache-control'), 'no-store');
      assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
      assert.equal(res.headers.get('access-control-allow-origin'), null);
    }
  });

  it('gives a wrong passcode and an unknown id the same answer', async () => {
    const { env, forms } = await setup();
    const wrong = await clientForm(ask(ID, 'not the passcode'), env, forms);
    const unknown = await clientForm(ask('nope-0000', PASSCODE), env, forms);
    const empty = await clientForm(ask(ID, ''), env, forms);
    for (const res of [wrong, unknown, empty]) {
      assert.equal(res.status, 403);
      assert.deepEqual(await res.json(), { error: 'no-match' });
    }
  });

  it('opens nothing for an id with a passcode but no form, or a form with no passcode', async () => {
    const { env, forms } = await setup();
    const other = 'other-form-0002';
    const withPasscodeOnly = { ...env, ONBOARD_PASSCODES: JSON.stringify({ [ID]: PASSCODE, [other]: 'quiet harbour lamp' }) };
    assert.equal((await clientForm(ask(other, 'quiet harbour lamp'), withPasscodeOnly, forms)).status, 403);
    const noPasscode = { ...env, ONBOARD_PASSCODES: JSON.stringify({}) };
    const res = await clientForm(ask(ID, PASSCODE), noPasscode, forms);
    assert.equal(res.status, 403);
    assert.deepEqual(await res.json(), { error: 'no-match' });
  });

  it('treats a stored passcode of only spaces or dashes as no passcode', async () => {
    const { env, forms } = await setup();
    const dashes = { ...env, ONBOARD_PASSCODES: JSON.stringify({ [ID]: '------------' }) };
    for (const typed of ['', '---', '   ']) assert.equal((await clientForm(ask(ID, typed), dashes, forms)).status, 403, JSON.stringify(typed));
  });

  it('is not fooled by object built-ins as ids or passcode keys', async () => {
    const { env, forms } = await setup();
    const tricky = { ...env, ONBOARD_PASSCODES: '{"__proto__":"x","constructor":"x","toString":"x","' + ID + '":"' + PASSCODE + '"}' };
    for (const id of ['constructor', 'tostring', 'hasownproperty']) assert.equal((await clientForm(ask(id, 'x'), tricky, forms)).status, 403, id);
    assert.equal((await clientForm(ask('__proto__', 'x'), tricky, forms)).status, 400);
    assert.equal((await clientForm(ask(ID, PASSCODE), tricky, forms)).status, 200);
  });

  it('logs nothing about the request: not the id, the passcode or the address', async () => {
    const { env, forms } = await setup();
    const said: string[] = [];
    const saved = { log: console.log, warn: console.warn, error: console.error };
    console.log = console.warn = console.error = (...a: unknown[]) => void said.push(a.map(String).join(' '));
    try {
      await clientForm(ask(ID, PASSCODE), env, forms);
      await clientForm(ask(ID, 'wrong passcode here'), env, forms);
      await clientForm(ask(ID, PASSCODE), { ...env, ONBOARD_KEY: newKey() }, forms);
      await clientForm(ask(ID, PASSCODE), { ...env, ONBOARD_PASSCODES: 'not json' }, forms);
    } finally {
      Object.assign(console, saved);
    }
    const all = said.join('\n');
    for (const secret of [ID, PASSCODE, '203.0.113.9', 'wrong passcode here']) assert.ok(!all.includes(secret), secret);
  });

  it('says only "not-configured" when the key does not open the form', async () => {
    const { env, forms } = await setup();
    const res = await clientForm(ask(ID, PASSCODE), { ...env, ONBOARD_KEY: newKey() }, forms);
    assert.equal(res.status, 503);
    assert.deepEqual(await res.json(), { error: 'not-configured' });
  });

  it('is not configured without a key or with unreadable passcodes', async () => {
    const { env, forms } = await setup();
    for (const bad of [{ ONBOARD_KEY: undefined }, { ONBOARD_PASSCODES: 'not json' }, { ONBOARD_PASSCODES: 'null' }, { ONBOARD_PASSCODES: '[]' }]) {
      assert.equal((await clientForm(ask(ID, PASSCODE), { ...env, ...bad }, forms)).status, 503, JSON.stringify(bad));
    }
  });
});

describe('clientForm: the request', () => {
  it('accepts POST only', async () => {
    const { env, forms } = await setup();
    const res = await clientForm(post(null, {}, 'GET'), env, forms);
    assert.equal(res.status, 405);
    assert.equal(res.headers.get('allow'), 'POST');
  });

  it('accepts JSON only', async () => {
    const { env, forms } = await setup();
    for (const type of ['text/plain', 'application/x-www-form-urlencoded', 'multipart/form-data', '']) {
      assert.equal((await clientForm(ask(ID, PASSCODE, { 'content-type': type }), env, forms)).status, 415, type);
    }
  });

  it('refuses a missing, null, malformed or foreign Origin with 403, never a crash', async () => {
    const { env, forms } = await setup();
    const origins = ['null', 'not a url', 'http://key-stroke.com.au', 'https://key-stroke.com.au.evil.example', 'https://evil.example', 'https://key-stroke.com.au:8443'];
    for (const origin of origins) {
      const res = await clientForm(ask(ID, PASSCODE, { origin }), env, forms);
      assert.equal(res.status, 403, origin);
      assert.deepEqual(await res.json(), { error: 'forbidden' });
    }
    const req = ask(ID, PASSCODE);
    req.headers.delete('origin');
    assert.equal((await clientForm(req, env, forms)).status, 403, 'no Origin');
    assert.equal((await clientForm(ask(ID, PASSCODE, { 'sec-fetch-site': 'cross-site' }), env, forms)).status, 403, 'cross-site');
  });

  it('refuses a body past 1 KB, whether or not Content-Length says so', async () => {
    const { env, forms } = await setup();
    const big = JSON.stringify({ id: ID, passcode: 'x'.repeat(MAX_CLIENT_BODY) });
    assert.equal((await clientForm(post(big), env, forms)).status, 413);
    let sent = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(c) {
        if (sent >= 2_000_000) return c.close();
        sent += 65_536;
        c.enqueue(new Uint8Array(65_536).fill(32));
      },
    });
    const chunked = new Request(URL_, { method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://key-stroke.com.au' }, body: stream, duplex: 'half' } as RequestInit);
    assert.equal((await clientForm(chunked, env, forms)).status, 413);
    assert.ok(sent < 200_000, `stopped reading early (${sent} bytes pulled)`);
  });

  it('refuses a body whose Content-Length says it is over 1 KB, before reading it', async () => {
    const { env, forms } = await setup();
    assert.equal((await clientForm(ask(ID, PASSCODE, { 'content-length': String(MAX_CLIENT_BODY + 1) }), env, forms)).status, 413);
  });

  it('refuses a body stream that breaks with 400, never a crash', async () => {
    const { env, forms } = await setup();
    assert.equal((await clientForm(streamed(broken()), env, forms)).status, 400);
  });

  it('refuses a body that is not an object with a well-formed id and passcode', async () => {
    const { env, forms } = await setup();
    const bodies = ['null', '[]', '"text"', '42', '{', '', JSON.stringify({ id: 'UPPER-CASE-ID', passcode: PASSCODE }), JSON.stringify({ id: 'short', passcode: PASSCODE }), JSON.stringify({ id: ID }), JSON.stringify({ id: ID, passcode: 'x'.repeat(201) }), JSON.stringify({ id: ID, passcode: 7 })];
    for (const b of bodies) {
      const res = await clientForm(post(b), env, forms);
      assert.equal(res.status, 400, b.slice(0, 40));
      assert.deepEqual(await res.json(), { error: 'bad-request' });
    }
  });

  it('turns a visitor away past the limit, counting IPv6 by its /64', async () => {
    const { env, forms, keys, block } = await setup();
    await clientForm(ask(ID, PASSCODE, { 'cf-connecting-ip': '2001:db8:85a3:12::1' }), env, forms);
    assert.equal(keys[0], rateKey('2001:db8:85a3:12::ffff', 'client'));
    assert.equal(keys[0], 'client:2001:db8:85a3:12::/64');
    block();
    const res = await clientForm(ask(ID, PASSCODE), env, forms);
    assert.equal(res.status, 429);
    assert.equal(res.headers.get('retry-after'), '60');
    // The limit comes before the body is read: a broken body still gets 429.
    assert.equal((await clientForm(streamed(broken()), env, forms)).status, 429);
  });

  it('counts a visitor with no address in one shared bucket', async () => {
    const { env, forms, keys } = await setup();
    const req = ask(ID, PASSCODE);
    req.headers.delete('cf-connecting-ip');
    await clientForm(req, env, forms);
    assert.equal(keys[0], 'client:unknown');
  });
});
