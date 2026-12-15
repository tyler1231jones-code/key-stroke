// Unit tests for the Worker's routes (src/worker.ts) and the classic quiz
// endpoint (POST /api/quiz/classic): its request checks, the rate limit it
// shares with the one-box quiz, and reCAPTCHA. Google is stood in for; every
// test stops before Claude, so nothing leaves this computer.
// Run with `npm test` (tools/test.mjs bundles this with esbuild for node:test).
import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/worker';
import quiz from '../src/content/quiz.json';

const SITE = 'https://key-stroke.com.au';
const CLASSIC = `${SITE}/api/quiz/classic`;
const TOKEN = 't'.repeat(40);
/** A valid set of answers: the first option of every question. */
const ANSWERS = Object.fromEntries(quiz.questions.map((q) => [q.id, [q.options[0].id]]));

function setup(over: Record<string, unknown> = {}) {
  const keys: string[] = [];
  let allow = true;
  const env = {
    ASSETS: { fetch: async () => new Response('asset') },
    ANTHROPIC_API_KEY: 'sk-test',
    RECAPTCHA_SECRET: 'secret',
    QUIZ_LIMIT: { limit: async ({ key }: { key: string }) => (keys.push(key), { success: allow }) },
    ...over,
  };
  return { env: env as never, keys, block: () => (allow = false) };
}

/** Google's answer, stood in. Records what was sent to it. */
const realFetch = globalThis.fetch;
const sentToGoogle: string[] = [];
function google(verdict: Record<string, unknown>) {
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    assert.match(String(url), /^https:\/\/www\.google\.com\/recaptcha\/api\/siteverify$/);
    sentToGoogle.push(String(init?.body));
    return new Response(JSON.stringify(verdict), { headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
}
afterEach(() => {
  globalThis.fetch = realFetch;
  sentToGoogle.length = 0;
});

const post = (body: BodyInit | null, headers: Record<string, string> = {}, url = CLASSIC) =>
  new Request(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: SITE, 'sec-fetch-site': 'same-origin', 'cf-connecting-ip': '203.0.113.9', ...headers },
    body,
  });
const classic = (over: Record<string, unknown> = {}, headers: Record<string, string> = {}) => post(JSON.stringify({ answers: ANSWERS, token: TOKEN, ...over }), headers);

describe('the Worker routes', () => {
  it('serves pages from the assets and refuses unknown /api/ paths', async () => {
    const { env } = setup();
    assert.equal(await (await worker.fetch(new Request(`${SITE}/`), env)).text(), 'asset');
    const res = await worker.fetch(new Request(`${SITE}/api/nope`), env);
    assert.equal(res.status, 404);
    assert.deepEqual(await res.json(), { error: 'not-found' });
  });

  it('accepts POST only on the three POST endpoints, saying so', async () => {
    const { env } = setup();
    for (const path of ['/api/quiz', '/api/quiz/classic', '/api/client']) {
      const res = await worker.fetch(new Request(`${SITE}${path}`), env);
      assert.equal(res.status, 405, path);
      assert.equal(res.headers.get('allow'), 'POST', path);
      assert.equal(res.headers.get('access-control-allow-origin'), null, path);
    }
  });

  it('reports which settings are present, never their values', async () => {
    const { env } = setup({ ONBOARD_LIMIT: { limit: async () => ({ success: true }) } });
    const body = (await (await worker.fetch(new Request(`${SITE}/api/health`), env)).json()) as Record<string, unknown>;
    assert.equal(body.onboardLimit, true);
    assert.ok(Object.values(body).every((v) => typeof v === 'boolean'));
  });
});

describe('POST /api/quiz/classic', () => {
  it('accepts JSON only', async () => {
    const { env } = setup();
    assert.equal((await worker.fetch(classic({}, { 'content-type': 'text/plain' }), env)).status, 415);
  });

  it('refuses a missing, null, malformed or foreign Origin with 403, never a crash', async () => {
    const { env } = setup();
    for (const origin of ['null', 'not a url', 'http://key-stroke.com.au', 'https://evil.example']) {
      const res = await worker.fetch(classic({}, { origin }), env);
      assert.equal(res.status, 403, origin);
      assert.deepEqual(await res.json(), { error: 'forbidden' });
    }
    const req = classic();
    req.headers.delete('origin');
    assert.equal((await worker.fetch(req, env)).status, 403);
  });

  it('refuses a body over 8 KB, however it is sent, and a body that breaks', async () => {
    const { env } = setup();
    assert.equal((await worker.fetch(classic({}, { 'content-length': '9000' }), env)).status, 413);
    let sent = 0;
    const big = new ReadableStream<Uint8Array>({
      pull(c) {
        if (sent >= 2_000_000) return c.close();
        sent += 65_536;
        c.enqueue(new Uint8Array(65_536).fill(32));
      },
    });
    const headers = { 'content-type': 'application/json', origin: SITE };
    assert.equal((await worker.fetch(new Request(CLASSIC, { method: 'POST', headers, body: big, duplex: 'half' } as RequestInit), env)).status, 413);
    assert.ok(sent < 200_000, `stopped reading early (${sent} bytes pulled)`);
    let once = false;
    const broken = new ReadableStream<Uint8Array>({
      pull(c) {
        if (once) return c.error(new Error('connection reset'));
        once = true;
        c.enqueue(new TextEncoder().encode('{'));
      },
    });
    assert.equal((await worker.fetch(new Request(CLASSIC, { method: 'POST', headers, body: broken, duplex: 'half' } as RequestInit), env)).status, 400);
  });

  it('refuses bodies that are not answers from the quiz', async () => {
    const { env } = setup();
    const bad = ['null', '[]', '"x"', '{', JSON.stringify({ token: TOKEN }), JSON.stringify({ answers: { ...ANSWERS, q1: ['not-an-option'] }, token: TOKEN }), JSON.stringify({ answers: ANSWERS, token: 'short' })];
    for (const b of bad) {
      const res = await worker.fetch(post(b), env);
      assert.equal(res.status, 400, b.slice(0, 40));
      assert.deepEqual(await res.json(), { error: 'bad-request' });
    }
  });

  it('shares the one-box quiz allowance, and turns a visitor away past it', async () => {
    const { env, keys, block } = setup();
    google({ success: false });
    await worker.fetch(classic(), env);
    assert.equal(keys[0], 'quiz:203.0.113.9');
    block();
    const res = await worker.fetch(classic(), env);
    assert.equal(res.status, 429);
    assert.deepEqual(await res.json(), { error: 'slow-down' });
  });

  it('turns a visitor away unless Google accepts the token for this action and this site', async () => {
    const { env } = setup();
    const ok = { success: true, action: 'quiz_result', score: 0.9, hostname: 'key-stroke.com.au' };
    for (const verdict of [{ success: false }, { ...ok, action: 'quiz_ask' }, { ...ok, score: 0.3 }, { ...ok, hostname: 'evil.example' }]) {
      google(verdict);
      const res = await worker.fetch(classic(), env);
      assert.equal(res.status, 403, JSON.stringify(verdict));
      assert.deepEqual(await res.json(), { error: 'forbidden' });
    }
    assert.ok(sentToGoogle.every((b) => b.includes('remoteip=203.0.113.9') && b.includes('secret=secret')));
  });

  it('is unavailable without its secrets, and says nothing more', async () => {
    const { env } = setup({ ANTHROPIC_API_KEY: undefined });
    const res = await worker.fetch(classic(), env);
    assert.equal(res.status, 503);
    assert.deepEqual(await res.json(), { error: 'unavailable' });
  });
});
