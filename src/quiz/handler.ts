// POST /api/quiz: one turn of the one-box quiz.
//
//   in:  { text, followUps: [{ question, answer }], token }
//   out: { status: "need_more", question: { text, options } }
//     or { status: "done", summary, serviceArea, fixFirst, recommendations }
//     or { error } with 4xx/5xx, and the page shows its fallback
//
// One turn works like this, and stops at the first step that fails:
//   1. POST only, JSON only, from this site's own pages only, and small.
//   2. The body is checked against src/quiz/limits.ts: text lengths, at most
//      three follow-ups (four turns in all).
//   3. The visitor's address may make a few calls a minute (QUIZ_LIMIT).
//   4. The reCAPTCHA v3 token is checked with Google, on every turn.
//   5. Claude reads the visitor's words against the catalogue and answers in
//      a fixed JSON shape. The answer is checked (src/quiz/ask.ts); if it
//      fails, Claude is asked once more, inside the same 15 seconds.
//   6. The page gets names and links from the catalogue, never from the
//      model, and no price at all.
//
// The browser holds the conversation and sends it back each turn. A visitor
// who edits it can change only their own result.
//
// This code's own log lines hold counts, timings and error codes. Never what
// was typed, never a token, never an address. (Cloudflare's request logs,
// `observability` in wrangler.jsonc, separately record each request's
// headers, including the address, but never the body.)
import { SYSTEM_PROMPT, answerSchema, checkAnswer, mustFinish, parseAskRequest, toPublic, userMessage, type Checked } from './ask';
import { MAX_BODY } from './limits';
import { isJson, json, rateKey, readCapped, sameOrigin } from '../lib/request';
import { ModelError, type ModelCall, type ModelReply } from './claude';

export interface AskEnv {
  ANTHROPIC_API_KEY?: string;
  ANTHROPIC_WORKSPACE_ID?: string;
  RECAPTCHA_SECRET?: string;
  RECAPTCHA_SECRET_KEY?: string;
  QUIZ_LIMIT?: { limit(options: { key: string }): Promise<{ success: boolean }> };
}

export interface AskDeps {
  /** Whether Google accepts the token for this action and this site. */
  human(token: string, secret: string, ip: string | null, hostname: string): Promise<boolean>;
  model(call: ModelCall): Promise<ModelReply>;
  now(): number;
  log(line: string): void;
}

/** The reCAPTCHA action the page asks for on each turn. A token for another action is refused. */
export const ASK_ACTION = 'quiz_ask';
/** The whole turn's time with Claude, both attempts included. */
export const TURN_MS = 15_000;
/** A second attempt starts only if at least this much of the turn is left. */
const RETRY_MIN_MS = 4_000;

/** The error codes the page can get. They say what to do, not what went wrong inside. */
const refuse = {
  method: () => json({ error: 'method' }, 405, { allow: 'POST' }),
  type: () => json({ error: 'bad-request' }, 415),
  forbidden: () => json({ error: 'forbidden' }, 403),
  tooLarge: () => json({ error: 'too-large' }, 413),
  bad: () => json({ error: 'bad-request' }, 400),
  slowDown: () => json({ error: 'slow-down' }, 429, { 'retry-after': '60' }),
  unavailable: () => json({ error: 'unavailable' }, 503),
};

export async function handleAsk(request: Request, env: AskEnv, deps: AskDeps): Promise<Response> {
  const started = deps.now();
  const done = (result: string, extra = '') => deps.log(`quiz-ask result=${result} ms=${deps.now() - started}${extra}`);

  // 1. The request itself.
  if (request.method !== 'POST') return refuse.method();
  if (!isJson(request)) return refuse.type();
  if (!sameOrigin(request)) {
    done('forbidden-origin');
    return refuse.forbidden();
  }
  if (Number(request.headers.get('content-length') ?? 0) > MAX_BODY) return refuse.tooLarge();
  const read = await readCapped(request, MAX_BODY);
  if (!read.ok) return read.why === 'too-large' ? refuse.tooLarge() : refuse.bad();

  // 2. What it holds.
  let body: unknown;
  try {
    body = JSON.parse(read.text);
  } catch {
    return refuse.bad();
  }
  const req = parseAskRequest(body);
  if (!req) {
    done('bad-request');
    return refuse.bad();
  }
  const turn = req.followUps.length + 1;

  const secret = env.RECAPTCHA_SECRET ?? env.RECAPTCHA_SECRET_KEY;
  if (!env.ANTHROPIC_API_KEY || !secret) {
    done('not-configured');
    return refuse.unavailable();
  }

  // 3. How often.
  const ip = request.headers.get('cf-connecting-ip');
  if (env.QUIZ_LIMIT && !(await env.QUIZ_LIMIT.limit({ key: rateKey(ip) })).success) {
    done('rate-limited', ` turn=${turn}`);
    return refuse.slowDown();
  }

  // 4. A person, on this site.
  let human = false;
  try {
    human = await deps.human(req.token, secret, ip, new URL(request.url).hostname);
  } catch {
    human = false;
  }
  if (!human) {
    done('recaptcha', ` turn=${turn}`);
    return refuse.forbidden();
  }

  // 5. Claude, at most twice inside the turn's time.
  const final = mustFinish(req);
  const call: Omit<ModelCall, 'timeoutMs'> = {
    apiKey: env.ANTHROPIC_API_KEY,
    workspace: env.ANTHROPIC_WORKSPACE_ID,
    system: SYSTEM_PROMPT,
    user: userMessage(req),
    schema: answerSchema(final),
  };
  let tokensIn = 0;
  let tokensOut = 0;
  let attempts = 0;
  let last = 'none';
  let seen = 'none';
  while (attempts < 2) {
    const left = TURN_MS - (deps.now() - started);
    if (attempts > 0 && left < RETRY_MIN_MS) break;
    attempts++;
    let reply: ModelReply;
    try {
      reply = await deps.model({ ...call, timeoutMs: Math.max(left, 1_000) });
    } catch (err) {
      last = err instanceof ModelError ? err.code : 'unknown';
      if (err instanceof ModelError && err.kind === 'retry') continue;
      break;
    }
    tokensIn += reply.inputTokens;
    tokensOut += reply.outputTokens;
    // A safety refusal is not retried: the same words would be refused again.
    if (reply.stopReason === 'refusal') {
      last = 'refusal';
      break;
    }
    let checked: Checked = { ok: false, why: `stop-${reply.stopReason}` };
    if (reply.stopReason === 'end_turn' && reply.json) {
      try {
        const parsed = JSON.parse(reply.json);
        // TEMPORARY (16 Dec 2026): the shape of the answer, never its text. Remove once the live quiz answers.
        seen = `status=${parsed?.status} summary=${typeof parsed?.summary === 'string' ? parsed.summary.length : typeof parsed?.summary} out=${reply.outputTokens}`;
        checked = checkAnswer(parsed, final, req.text);
      } catch {
        checked = { ok: false, why: 'json' };
      }
    }
    if (checked.ok) {
      const answer = checked.answer;
      const recs = answer.status === 'done' ? answer.recommendations.length : 0;
      done(answer.status, ` turn=${turn} attempts=${attempts} recs=${recs} in=${tokensIn} out=${tokensOut}`);
      const answered = json(toPublic(answer));
      answered.headers.set('x-quiz-why', `ok; attempts=${attempts}; ${seen}`);
      return answered;
    }
    last = checked.why;
  }

  // 6. Nothing usable: the page shows its fallback.
  done('fallback', ` turn=${turn} attempts=${attempts} why=${last} in=${tokensIn} out=${tokensOut}`);
  // TEMPORARY (16 Dec 2026): the reason code, never the text, to diagnose the live fallback. Remove once fixed.
  const fellBack = refuse.unavailable();
  fellBack.headers.set('x-quiz-why', `${last}; attempts=${attempts}; ${seen}`);
  return fellBack;
}

/** Google's check of a reCAPTCHA v3 token: right site, right action, score of 0.5 or more. */
export async function recaptchaV3(token: string, secret: string, ip: string | null, hostname: string, action = ASK_ACTION): Promise<boolean> {
  const body = new URLSearchParams({ secret, response: token });
  if (ip) body.set('remoteip', ip);
  const response = await fetch('https://www.google.com/recaptcha/api/siteverify', { method: 'POST', body, signal: AbortSignal.timeout(5_000) });
  if (!response.ok) return false;
  const verdict = (await response.json()) as { success?: boolean; score?: number; action?: string; hostname?: string };
  return verdict.success === true && verdict.action === action && (verdict.score ?? 0) >= 0.5 && verdict.hostname === hostname;
}
