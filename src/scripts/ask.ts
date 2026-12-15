// The one-box quiz (/quiz). Four steps on one page:
//
//   1. The box: the visitor types what they want done.
//   2. A follow-up question, only when the Worker asks one (three at most).
//   3. The result: what to fix first, one to three products with a reason
//      each. No prices: each product says "Quoted once scoped".
//   4. The enquiry form, pre-filled from the result, which the visitor can
//      change before sending (src/scripts/forms.ts sends it).
//
// The page holds the conversation and sends all of it to /api/quiz each turn,
// with a fresh reCAPTCHA token. Every string that came from the model is set
// with textContent. Nothing is put in the address bar. The finished result is
// kept in this tab (sessionStorage) so a reload shows it again; "Start again"
// clears it.
//
// Any failure (no answer in time, a refusal, a rate limit, reCAPTCHA not
// loading) shows the fallback, and keeps what the visitor typed.
import { figureRuns } from '../lib/format';
import { MAX_ANSWER, MAX_FOLLOW_UPS, MAX_TEXT, QUOTED_ONCE_SCOPED } from '../quiz/limits';
import type { PublicAnswer } from '../quiz/ask';
import { initForms, tokenFor } from './forms';
import { initSite, initReveal } from './site';

declare global {
  interface Window {
    KSAnim?: { mountAll(root?: ParentNode): void };
  }
}

type Done = Extract<PublicAnswer, { status: 'done' }>;
type Asked = Extract<PublicAnswer, { status: 'need_more' }>;
interface FollowUp {
  question: string;
  answer: string;
}
interface Kept {
  text: string;
  followUps: FollowUp[];
  result: Done;
}

/** The Worker gives up after 15 seconds; this covers that, reCAPTCHA and the network. */
const WAIT = 22_000;
const KEPT = 'ks-ask';
const ROLL = 180;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T | null;
const top = $('ask-top');
const progress = $('ask-progress');
const stepNo = $('ask-step');
const box = $<HTMLFormElement>('ask-form');
const text = $<HTMLTextAreaElement>('ask-text');
const textError = $('ask-text-error');
const used = $('ask-used');
const countLive = $('ask-count-live');
const send = $<HTMLButtonElement>('ask-send');
const follow = $<HTMLFormElement>('ask-follow');
const followQ = $('ask-follow-q');
const optionsEl = $('ask-options');
const otherWrap = $('ask-other-wrap');
const other = $<HTMLInputElement>('ask-other');
const otherError = $('ask-other-error');
const next = $<HTMLButtonElement>('ask-next');
const status = $('ask-status');
const fallback = $('ask-fallback');
const fallbackWhy = $('ask-fallback-why');
const resultEl = $('ask-result');
const enquiry = $('ask-enquiry');

let followUps: FollowUp[] = [];
let asked: { text: string; options: string[] } | null = null;
let busy = false;

/* ---------- Small DOM helpers ---------- */
/** Copy with every numeral in the data family. Always text, never HTML. */
function figured(node: HTMLElement, copy: string): void {
  for (const run of figureRuns(copy)) {
    if (run.fig) {
      const s = document.createElement('span');
      s.className = 'fig';
      s.textContent = run.text;
      node.appendChild(s);
    } else {
      node.appendChild(document.createTextNode(run.text));
    }
  }
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', copy = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (copy) figured(node, copy);
  return node;
}

/** Only a product page on this site, whatever a stored or edited result says. */
const productLink = (href: string): string => (/^\/products\/[a-z0-9-]+$/.test(href) ? href : '/products');

function setError(out: HTMLElement | null, field: HTMLElement | null, message: string): void {
  if (field) {
    if (message) field.setAttribute('aria-invalid', 'true');
    else field.removeAttribute('aria-invalid');
  }
  if (out) {
    out.textContent = message;
    out.hidden = !message;
  }
}

function waiting(button: HTMLButtonElement | null, on: boolean): void {
  busy = on;
  if (!button) return;
  button.disabled = on;
  button.setAttribute('aria-busy', String(on));
  button.textContent = on ? 'Reading what you wrote' : (button.dataset.label ?? 'Next');
  if (status) status.textContent = on ? 'Working out where to start. This takes a few seconds.' : '';
}

/* ---------- The box ---------- */
function count(): void {
  if (!text || !used) return;
  const n = text.value.length;
  used.textContent = String(n);
  // A screen reader hears the count only as the limit comes near, not on every key.
  const left = MAX_TEXT - n;
  const say = left === 0 ? `You have reached the limit of ${MAX_TEXT} characters.` : left <= 50 && left % 10 === 0 ? `${left} characters left.` : '';
  if (countLive && say && countLive.textContent !== say) countLive.textContent = say;
}

/** The examples in the empty box take turns, until the visitor starts typing. */
function rotateExamples(): void {
  if (!text) return;
  let examples: string[] = [];
  try {
    examples = JSON.parse(text.dataset.examples ?? '[]');
  } catch {
    return;
  }
  if (examples.length < 2) return;
  let i = 0;
  const timer = window.setInterval(() => {
    if (text.value || document.activeElement === text) return;
    i = (i + 1) % examples.length;
    text.placeholder = examples[i];
  }, 4000);
  text.addEventListener('input', () => window.clearInterval(timer), { once: true });
}

/* ---------- Checking what arrives ---------- */
// Whatever comes back from the Worker, or out of this tab's storage, is
// checked for shape before anything is hidden or shown. A wrong shape is
// treated as a failure, never half-drawn.
const isText = (v: unknown): v is string => typeof v === 'string' && v.length <= 2000;
const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

function isAsked(a: unknown): a is Asked {
  if (!isRecord(a) || a.status !== 'need_more' || !isRecord(a.question)) return false;
  const q = a.question;
  return isText(q.text) && Array.isArray(q.options) && q.options.length >= 2 && q.options.length <= 5 && q.options.every(isText);
}

function isDone(a: unknown): a is Done {
  if (!isRecord(a) || a.status !== 'done' || !isText(a.summary) || !isText(a.serviceArea)) return false;
  if (!Array.isArray(a.recommendations) || a.recommendations.length > 3) return false;
  return a.recommendations.every(
    (x) =>
      isRecord(x) &&
      ['name', 'href', 'reason', 'animation', 'service'].every((k) => isText(x[k])) &&
      typeof x.notAPerson === 'boolean',
  );
}

/* ---------- Talking to the Worker ---------- */
type Reply = { ok: true; answer: PublicAnswer } | { ok: false; why: 'slow-down' | 'other' };

async function turn(): Promise<Reply> {
  const stop = new AbortController();
  let timer = 0;
  const late = new Promise<Reply>((ok) => {
    timer = window.setTimeout(() => {
      stop.abort();
      ok({ ok: false, why: 'other' });
    }, WAIT);
  });
  const asking = (async (): Promise<Reply> => {
    try {
      const token = await tokenFor('quiz_ask');
      const response = await fetch('/api/quiz', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text: text?.value.trim() ?? '', followUps, token }),
        signal: stop.signal,
      });
      if (response.status === 429) return { ok: false, why: 'slow-down' };
      if (!response.ok) return { ok: false, why: 'other' };
      const answer: unknown = await response.json();
      if (isAsked(answer) || isDone(answer)) return { ok: true, answer };
      return { ok: false, why: 'other' };
    } catch {
      return { ok: false, why: 'other' };
    }
  })();
  try {
    return await Promise.race([asking, late]);
  } finally {
    window.clearTimeout(timer);
  }
}

async function ask(button: HTMLButtonElement | null): Promise<void> {
  if (busy) return;
  if (fallback) fallback.hidden = true;
  waiting(button, true);
  const reply = await turn();
  waiting(button, false);
  if (!reply.ok) {
    showFallback(reply.why);
    return;
  }
  const answer = reply.answer;
  // The Worker never asks a fourth question; if a page edited by hand made it, finish here.
  if (answer.status === 'need_more' && followUps.length < MAX_FOLLOW_UPS) showQuestion(answer.question);
  else if (answer.status === 'done') showResult(answer);
  else showFallback('other');
}

/* ---------- Step 2: a follow-up ---------- */
function showQuestion(q: { text: string; options: string[] }): void {
  if (!follow || !followQ || !optionsEl) return;
  asked = q;
  followQ.textContent = '';
  figured(followQ, q.text);
  optionsEl.textContent = '';
  const name = `ask-q${followUps.length + 1}`;
  [...q.options, 'Other'].forEach((option, i) => {
    const label = el('label', 'quiz-option');
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = name;
    input.value = i < q.options.length ? String(i) : 'other';
    const face = el('span');
    face.appendChild(el('span', 'quiz-label', option));
    label.append(input, face);
    optionsEl.appendChild(label);
  });
  if (other) other.value = '';
  if (otherWrap) otherWrap.hidden = true;
  setError(otherError, other, '');
  if (stepNo) stepNo.textContent = String(followUps.length + 1);
  if (progress) progress.hidden = false;
  if (box) box.hidden = true;
  follow.hidden = false;
  window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  followQ.focus({ preventScroll: true });
}

function chosen(): string | null {
  const input = follow?.querySelector<HTMLInputElement>('input[type="radio"]:checked');
  if (!input || !asked) return null;
  if (input.value !== 'other') return asked.options[Number(input.value)] ?? null;
  return other?.value.trim() ? other.value.trim().slice(0, MAX_ANSWER) : '';
}

function answerQuestion(): void {
  if (busy || !asked) return;
  const answer = chosen();
  if (answer === null) {
    if (status) status.textContent = 'Choose one of the answers, or Other.';
    follow?.querySelector<HTMLInputElement>('input[type="radio"]')?.focus();
    return;
  }
  if (answer === '') {
    setError(otherError, other, 'Type a few words, or choose one of the answers.');
    other?.focus();
    return;
  }
  followUps = [...followUps, { question: asked.text, answer }];
  void ask(next).then(() => {
    // A failed turn takes the answer back, so trying again sends the same conversation.
    if (fallback && !fallback.hidden) followUps = followUps.slice(0, -1);
  });
}

/* ---------- Step 3: the result ---------- */
function showResult(r: Done, restoring = false): void {
  if (!resultEl) return;
  const visitorText = text?.value.trim() ?? '';
  if (!restoring) {
    try {
      sessionStorage.setItem(KEPT, JSON.stringify({ text: visitorText, followUps, result: r } satisfies Kept));
    } catch {}
  }
  if (box) box.hidden = true;
  if (follow) follow.hidden = true;
  if (top) top.hidden = true;
  if (fallback) fallback.hidden = true;
  resultEl.textContent = '';
  const items = r.recommendations;
  const first = items[0];

  // 1. What to fix first.
  const read = el('div', 'result-read');
  const h = el('h2', 'display-l', first ? 'What to fix first.' : 'We could not match that to something we build.');
  h.tabIndex = -1;
  read.appendChild(h);
  if (first) {
    const lead = el('p', 'lede');
    lead.append('Start with ');
    const link = el('a', '', first.name);
    link.href = productLink(first.href);
    lead.append(link, '. ');
    figured(lead, first.reason);
    read.appendChild(lead);
  } else {
    read.appendChild(el('p', 'lede', 'That does not mean we cannot help. Tell us a little more in the form below and one of us will reply, or try the classic quiz.'));
  }
  const told = el('div', 'ask-told');
  told.appendChild(el('p', 'plate', 'What you told us, in short'));
  told.appendChild(el('p', 'body', r.summary));
  read.appendChild(told);
  resultEl.appendChild(read);

  // 2. The products, in the order to do them, each with its reason. Never a price.
  if (items.length) {
    const block = el('div', 'result-block');
    block.setAttribute('data-reveal', '');
    block.appendChild(el('h3', 'display-m', items.length === 1 ? 'What we would suggest' : 'What we would suggest, in order'));
    block.appendChild(el('p', 'plate ask-label', 'AI suggestion.'));
    const list = el('ol', 'result-items');
    items.forEach((item, i) => {
      const li = el('li', 'result-item');
      li.setAttribute('data-reveal', 'card');
      li.style.setProperty('--i', String(i));
      li.appendChild(el('span', 'n', String(i + 1)));
      const body = el('div', 'result-item-body');
      body.appendChild(el('p', 'display-s', item.name));
      body.appendChild(el('p', 'body-s', item.reason));
      if (item.notAPerson) body.appendChild(el('p', 'body-s muted', 'Not a person.'));
      const cost = el('p', 'result-cost');
      cost.appendChild(el('span', 'unit', QUOTED_ONCE_SCOPED));
      body.appendChild(cost);
      li.appendChild(body);
      // The product's loop and a link to its page, as on the classic result.
      const side = el('div', 'result-item-loop');
      const host = el('div', 'ks-anim-host ks-loop ks-loop-mini');
      const loop = document.createElement('div');
      loop.dataset.ks = item.animation;
      host.appendChild(loop);
      side.appendChild(host);
      const link = el('a', 'more body-s', `About ${item.name}`);
      link.href = productLink(item.href);
      side.appendChild(link);
      li.appendChild(side);
      list.appendChild(li);
    });
    block.appendChild(list);
    block.appendChild(
      el(
        'p',
        'body-s muted',
        'This is an AI suggestion, made from what you typed. Nothing on it is a price: we quote a fixed total once we have scoped the work, after a free consultation. A real person, Kieran or Tyler, checks it with you before anything is quoted.',
      ),
    );
    resultEl.appendChild(block);
  }

  // 4. The enquiry form, pre-filled and editable.
  prefill(r, visitorText);

  resultEl.hidden = false;
  window.KSAnim?.mountAll(resultEl);
  window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  h.focus({ preventScroll: true });
  initReveal(resultEl.parentElement ?? resultEl);
}

function prefill(r: Done, visitorText: string): void {
  if (!enquiry) return;
  const field = <T extends HTMLElement>(name: string) => enquiry.querySelector<T>(`[name="${name}"]`);
  const service = field<HTMLSelectElement>('service');
  if (service && Array.from(service.options).some((o) => o.value === r.serviceArea)) service.value = r.serviceArea;
  const message = field<HTMLTextAreaElement>('message');
  if (message && !message.value) message.value = r.summary;
  const hidden = (name: string, value: string) => {
    const input = field<HTMLInputElement>(name);
    if (input) input.value = value;
  };
  hidden(
    'quiz_answers',
    [`Typed in the box: ${visitorText}`, ...followUps.map((f, i) => `Follow-up ${i + 1}: ${f.question} ${f.answer}`)].join('\n'),
  );
  hidden(
    'quiz_recommended',
    r.recommendations.length
      ? r.recommendations.map((x, i) => `${i + 1}. ${x.name} (${x.service}): ${x.reason}`).join('\n')
      : 'No product matched.',
  );
  hidden('quiz_result', `AI suggestion from the one-box quiz. Summary: ${r.summary}`);
  enquiry.hidden = false;
}

/* ---------- The fallback ---------- */
function showFallback(why: 'slow-down' | 'other'): void {
  if (!fallback) return;
  if (fallbackWhy) {
    fallbackWhy.textContent =
      why === 'slow-down'
        ? 'That was a lot of tries in a short time. Wait a minute and try again, or take another way in. Nothing you typed is lost.'
        : 'Nothing you typed is lost. Try again in a minute, or take another way in.';
  }
  fallback.hidden = false;
  fallback.scrollIntoView({ block: 'nearest' });
  fallback.focus({ preventScroll: true });
}

/* ---------- Start again ---------- */
function restart(): void {
  try {
    sessionStorage.removeItem(KEPT);
  } catch {}
  followUps = [];
  asked = null;
  if (text) text.value = '';
  count();
  setError(textError, text, '');
  if (resultEl) {
    resultEl.hidden = true;
    resultEl.textContent = '';
  }
  if (follow) follow.hidden = true;
  if (fallback) fallback.hidden = true;
  if (progress) progress.hidden = true;
  if (top) top.hidden = false;
  if (status) status.textContent = '';
  if (enquiry) {
    enquiry.hidden = true;
    const form = enquiry.querySelector<HTMLFormElement>('form');
    const thanks = enquiry.querySelector<HTMLElement>('.form-thanks');
    form?.reset();
    if (form) form.hidden = false;
    if (thanks) thanks.hidden = true;
  }
  if (box) box.hidden = false;
  window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  text?.focus({ preventScroll: true });
}

/* ---------- Wiring ---------- */
/** A result kept in this tab is shown again on reload. Anything odd in it is thrown away, and the box is shown. */
function restore(): boolean {
  let kept: Partial<Kept> | null = null;
  try {
    kept = JSON.parse(sessionStorage.getItem(KEPT) ?? 'null');
  } catch {
    kept = null;
  }
  if (kept === null) return false;
  const valid =
    isRecord(kept) &&
    typeof kept.text === 'string' &&
    isDone(kept.result) &&
    Array.isArray(kept.followUps) &&
    kept.followUps.every((f) => isRecord(f) && isText(f.question) && isText(f.answer));
  if (!valid) {
    restart();
    return false;
  }
  try {
    if (text) text.value = kept.text!.slice(0, MAX_TEXT);
    followUps = kept.followUps!.slice(0, MAX_FOLLOW_UPS);
    showResult(kept.result!, true);
    return true;
  } catch {
    restart();
    return false;
  }
}

if (box && text && follow) {
  box.hidden = false;
  count();
  rotateExamples();
  text.addEventListener('input', () => {
    count();
    if (text.getAttribute('aria-invalid') === 'true' && text.value.trim()) setError(textError, text, '');
  });
  box.addEventListener('submit', (event) => {
    event.preventDefault();
    if (busy) return;
    if (!text.value.trim()) {
      setError(textError, text, 'Type what you want to get done, in a sentence or two.');
      text.focus();
      return;
    }
    setError(textError, text, '');
    followUps = [];
    void ask(send);
  });
  follow.addEventListener('submit', (event) => {
    event.preventDefault();
    answerQuestion();
  });
  follow.addEventListener('change', (event) => {
    const input = event.target as HTMLInputElement;
    if (input.type !== 'radio') return;
    if (status) status.textContent = '';
    const isOther = input.value === 'other';
    if (otherWrap) otherWrap.hidden = !isOther;
    if (!isOther) setError(otherError, other, '');
  });
  // A tap on an answer moves on, as in the classic quiz. "Other" waits for its words; keyboard users press Next.
  follow.addEventListener('click', (event) => {
    const input = event.target as HTMLInputElement;
    if (input.type !== 'radio' || event.detail === 0) return;
    if (input.value === 'other') {
      window.setTimeout(() => other?.focus(), 0);
      return;
    }
    window.setTimeout(answerQuestion, ROLL);
  });
  other?.addEventListener('input', () => {
    if (other.value.trim()) setError(otherError, other, '');
  });
  document.querySelectorAll<HTMLElement>('[data-ask-restart]').forEach((b) => b.addEventListener('click', restart));
  restore();
}
initForms();
initSite();
document.documentElement.classList.add('run');
