// node tools/quiz-test.mjs [--base http://localhost:8788]
//
// Walks the one-box quiz (/quiz) in Edge at desktop and phone size, with the
// mouse and with the keyboard only, and with JavaScript off. Run it against
// `npx wrangler dev --local --port 8788` (launch config "worker"), which
// serves dist/ and the real Worker.
//
// Google's reCAPTCHA script is stood in, so the page gets a token without a
// real visitor. The answers from /api/quiz are stood in for the follow-up and
// result screens, built from the real catalogue with src/quiz/ask.ts, so the
// screens show exactly what the Worker would send. One run is left to the real
// Worker, which refuses the stand-in token: that is the fallback a visitor
// sees when reCAPTCHA fails.
//
// Screenshots and results go to shots/quiz-one-box/ (not in git).
import { build } from 'esbuild';
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const i = process.argv.indexOf('--base');
const BASE = i > 0 ? process.argv[i + 1] : 'http://localhost:8788';
const out = join(root, 'shots', 'quiz-one-box');
mkdirSync(out, { recursive: true });

// Answers built the way the Worker builds them.
const entry = join(root, 'node_modules', '.cache', 'keystroke-tests', 'quiz-test-entry.mjs');
await build({
  stdin: { contents: `export { toPublic } from './src/quiz/ask';\nexport { site } from './src/lib/data';`, resolveDir: root, loader: 'ts' },
  outfile: entry,
  bundle: true,
  platform: 'node',
  format: 'esm',
  packages: 'external',
  logLevel: 'warning',
});
const { toPublic, site } = await import(pathToFileURL(entry).href);
const HOSTILE = '<img src=x onerror="window.__xss=1">';
const QUESTION = { status: 'need_more', question: { text: 'Which accounting system do you use?', options: ['Xero', 'MYOB', 'QuickBooks Online', 'None yet'] } };
const RESULT = toPublic({
  status: 'done',
  summary: `Our invoices and bank feed never match in Xero, and month end takes days. ${HOSTILE}`,
  serviceArea: 'Automation and AI agents',
  fixFirst: 'clear-reconciliation',
  recommendations: [
    { productId: 'clear-reconciliation', reason: 'Matches your Xero bank feed to invoices each night, so month end stops taking days.' },
    { productId: 'count-reporting-pack', reason: `Once the books match, a monthly pack shows which jobs made money. ${HOSTILE}` },
    { productId: 'build-website', reason: 'You mentioned the old site gets no enquiries; a new one fixes that.' },
  ],
});
const NO_MATCH = toPublic({ status: 'done', summary: 'I need a plumber to fix a leaking tap.', serviceArea: 'Not sure yet', fixFirst: null, recommendations: [] });

const STUB = `window.grecaptcha = { ready: (f) => f(), execute: () => Promise.resolve('stand-in-token-' + 'x'.repeat(40)) };`;
const SIZES = [
  { name: 'desktop', viewport: { width: 1440, height: 900 } },
  { name: 'phone', viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
];

const results = [];
const check = (name, pass, detail = '') => {
  results.push({ name, pass, detail });
  console.log(`${pass ? 'ok  ' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`);
};

/** Contrast ratio of an element's text against the first opaque background behind it. */
const contrastOf = (page, selector, pseudo = null) =>
  page.evaluate(
    ([sel, pseudo]) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const parse = (c) => (c.match(/[\d.]+/g) || []).map(Number);
      const lum = ([r, g, b]) => {
        const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
        return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
      };
      const fg = parse(getComputedStyle(el, pseudo).color);
      let node = el;
      let bg = [255, 255, 255, 1];
      while (node) {
        const c = parse(getComputedStyle(node).backgroundColor);
        if (c.length === 3 || (c.length === 4 && c[3] > 0.9)) {
          bg = c;
          break;
        }
        node = node.parentElement;
      }
      const [a, b] = [lum(fg), lum(bg)].sort((x, y) => y - x);
      return Math.round(((a + 0.05) / (b + 0.05)) * 100) / 100;
    },
    [selector, pseudo],
  );

const browser = await chromium.launch({ channel: 'msedge' });
for (const size of SIZES) {
  const context = await browser.newContext({ viewport: size.viewport, deviceScaleFactor: size.deviceScaleFactor ?? 1, isMobile: size.isMobile, hasTouch: size.hasTouch, reducedMotion: 'reduce' });
  await context.route(/www\.google\.com\/recaptcha\/api\.js/, (route) => route.fulfill({ contentType: 'text/javascript', body: STUB }));
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // The browser logs each refused request (the 503, 429 and 403 this walk asks for); those are not script errors.
  page.on('console', (m) => m.type() === 'error' && !m.text().startsWith('Failed to load resource') && errors.push(m.text()));
  const shot = (name) => page.screenshot({ path: join(out, `${size.name}-${name}.png`), fullPage: name.startsWith('result') });
  const tag = (s) => `${size.name}: ${s}`;
  let answers = [];
  let bodies = [];
  await page.route('**/api/quiz', async (route) => {
    bodies.push(JSON.parse(route.request().postData() || '{}'));
    const next = answers.shift();
    if (!next) return route.continue(); // the real Worker
    await route.fulfill({ status: next.status ?? 200, contentType: 'application/json', body: JSON.stringify(next.body) });
  });

  // 1. The box.
  await page.goto(`${BASE}/quiz`, { waitUntil: 'networkidle' });
  await shot('1-box');
  const label = await page.evaluate(() => document.querySelector('label[for="ask-text"]')?.textContent?.trim());
  check(tag('the box has its label'), label === 'What do you want to get done?', label);
  check(tag('privacy line beside the box'), (await page.textContent('#ask-help')).includes("Don't include passwords or personal details."));
  check(tag('reCAPTCHA notice with privacy and terms links'), (await page.locator('#ask-form .form-legal a[href="/privacy"]').count()) === 1 && (await page.locator('#ask-form .form-legal a[href="/terms"]').count()) === 1);
  check(tag('"Prefer the old quiz?" links to /quiz/classic'), (await page.getAttribute('#ask-form a.quiz-back', 'href')) === '/quiz/classic');
  check(tag('textarea holds at most 800 characters'), (await page.getAttribute('#ask-text', 'maxlength')) === '800');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check(tag('no sideways scroll'), overflow <= 0, `${overflow}px`);

  // 2. Sending an empty box says what to do.
  await page.click('#ask-send');
  check(tag('empty box: error shown and focus stays in the box'), (await page.isVisible('#ask-text-error')) && (await page.evaluate(() => document.activeElement?.id)) === 'ask-text');
  check(tag('empty box: marked invalid'), (await page.getAttribute('#ask-text', 'aria-invalid')) === 'true');
  await shot('2-empty');

  // 3. The counter, then a follow-up question.
  await page.fill('#ask-text', 'Our invoices and bank feed never match in Xero');
  check(tag('counter counts'), (await page.textContent('#ask-used')) === String('Our invoices and bank feed never match in Xero'.length));
  answers = [{ body: QUESTION }];
  bodies = [];
  await page.click('#ask-send');
  await page.waitForSelector('#ask-follow:not([hidden])');
  check(tag('first turn sends the text, no follow-ups and a token'), bodies[0]?.text === 'Our invoices and bank feed never match in Xero' && bodies[0]?.followUps?.length === 0 && typeof bodies[0]?.token === 'string');
  check(tag('question shown with 4 options and Other'), (await page.locator('#ask-options input[type="radio"]').count()) === 5);
  check(tag('focus moves to the question'), (await page.evaluate(() => document.activeElement?.id)) === 'ask-follow-q');
  check(tag('progress says follow-up 1'), (await page.isVisible('#ask-progress')) && (await page.textContent('#ask-step')) === '1');
  const optionHeight = await page.locator('.quiz-option').first().evaluate((el) => el.getBoundingClientRect().height);
  check(tag('answer targets at least 44px high'), optionHeight >= 44, `${Math.round(optionHeight)}px`);
  await shot('3-question');

  // 4. "Other" waits for words; then the result.
  await page.locator('.quiz-option', { hasText: 'Other' }).click();
  check(tag('"Other" opens a text field'), await page.isVisible('#ask-other'));
  await page.click('#ask-next');
  check(tag('"Other" with no words asks for some'), await page.isVisible('#ask-other-error'));
  await page.fill('#ask-other', 'Reckon, but moving to Xero');
  await shot('4-other');
  answers = [{ body: RESULT }];
  bodies = [];
  await page.click('#ask-next');
  await page.waitForSelector('#ask-result:not([hidden])');
  check(tag('second turn sends the earlier answer'), bodies[0]?.followUps?.[0]?.answer === 'Reckon, but moving to Xero' && bodies[0]?.followUps?.[0]?.question === QUESTION.question.text);
  const r = await page.evaluate(() => ({
    h: document.querySelector('#ask-result h2')?.textContent,
    focus: document.activeElement?.tagName + ':' + document.activeElement?.textContent,
    items: [...document.querySelectorAll('#ask-result .result-item')].map((li) => li.querySelector('.display-s')?.textContent),
    costs: [...document.querySelectorAll('#ask-result .result-cost')].map((c) => c.textContent),
    resultText: document.querySelector('#ask-result')?.textContent ?? '',
    notAPerson: [...document.querySelectorAll('#ask-result .result-item')].map((li) => li.textContent.includes('Not a person.')),
    label: document.querySelector('.ask-label')?.textContent,
    imgs: document.querySelectorAll('#ask-result img, #ask-enquiry img').length,
    xss: window.__xss === 1,
    literal: document.querySelector('#ask-result')?.textContent.includes('<img src=x'),
    service: document.querySelector('#ask-contact [name="service"]')?.value,
    message: document.querySelector('#ask-contact [name="message"]')?.value,
    answersField: document.querySelector('#ask-contact [name="quiz_answers"]')?.value,
    recField: document.querySelector('#ask-contact [name="quiz_recommended"]')?.value,
    form: !document.querySelector('#ask-enquiry')?.hidden,
  }));
  check(tag('result: "What to fix first." with focus on it'), r.h === 'What to fix first.' && r.focus.startsWith('H2:'));
  check(tag('result: three products, fix-first on top'), r.items.length === 3 && r.items[0] === RESULT.recommendations[0].name, r.items.join(' / '));
  check(tag('result: no prices, every product "Quoted once scoped"'), r.costs.length === 3 && r.costs.every((c) => c === 'Quoted once scoped') && !r.resultText.includes('$'), r.costs.join(' | '));
  check(tag('result: labelled an AI suggestion'), r.label === 'AI suggestion.');
  check(tag('result: crew product says "Not a person."'), r.notAPerson[0] === RESULT.recommendations[0].notAPerson && RESULT.recommendations[0].notAPerson, String(r.notAPerson));
  check(tag('model strings set as text: no element made, nothing ran'), r.imgs === 0 && !r.xss && r.literal);
  check(tag('form: service pre-filled'), r.service === 'Automation and AI agents', r.service);
  check(tag('form: message pre-filled with the summary, editable'), r.message === RESULT.summary);
  check(tag('form: hidden fields carry the text, answers and picks'), r.answersField.includes('Typed in the box: Our invoices') && r.answersField.includes('Reckon') && r.recField.startsWith('1. '));
  check(tag('form shown under the result'), r.form);
  await shot('result-full');

  // 5. Reload keeps the result in this tab; Start again clears it.
  await page.reload({ waitUntil: 'networkidle' });
  check(tag('reload shows the same result'), (await page.isVisible('#ask-result')) && (await page.locator('#ask-result .result-item').count()) === 3);
  await page.locator('#ask-enquiry [data-ask-restart]').click();
  check(tag('Start again: empty box, focus in it, nothing kept'),
    (await page.isVisible('#ask-form')) && (await page.inputValue('#ask-text')) === '' && (await page.evaluate(() => document.activeElement?.id)) === 'ask-text' && (await page.evaluate(() => sessionStorage.getItem('ks-ask'))) === null && !(await page.isVisible('#ask-enquiry')));

  // 6. Failures land on the fallback, with the text kept.
  for (const [name, status, expect] of [['fallback-503', 503, 'Try again in a minute'], ['fallback-429', 429, 'a lot of tries']]) {
    await page.fill('#ask-text', 'help with my business');
    answers = [{ status, body: { error: 'x' } }];
    await page.click('#ask-send');
    await page.waitForSelector('#ask-fallback:not([hidden])');
    const f = await page.evaluate(() => ({
      why: document.querySelector('#ask-fallback-why')?.textContent,
      links: [...document.querySelectorAll('#ask-fallback a')].map((a) => a.getAttribute('href')),
      text: document.querySelector('#ask-text')?.value,
      focus: document.activeElement?.id,
      button: document.querySelector('#ask-send')?.disabled,
    }));
    check(tag(`${status}: fallback with classic quiz, email and contact`), f.why.includes(expect) && f.links.includes('/quiz/classic') && f.links.includes(`mailto:${site.email}`) && f.links.some((h) => h.startsWith('/contact')), f.links.join(' '));
    check(tag(`${status}: text kept, button usable again, focus on the message`), f.text === 'help with my business' && f.button === false && f.focus === 'ask-fallback');
    if (status === 503) await shot('5-fallback');
  }

  // 7. The real Worker: the stand-in token is refused, and the page falls back.
  answers = [];
  await page.click('#ask-send');
  await page.waitForFunction(() => !document.querySelector('#ask-send')?.disabled && !document.querySelector('#ask-fallback')?.hidden, null, { timeout: 30_000 });
  check(tag('real Worker refusing reCAPTCHA: page falls back, never stuck'), await page.isVisible('#ask-fallback'));

  // 8. A "nothing fits" result.
  await page.locator('#ask-fallback').evaluate((el) => (el.hidden = true));
  answers = [{ body: NO_MATCH }];
  await page.click('#ask-send');
  await page.waitForSelector('#ask-result:not([hidden])');
  check(tag('no match: says so and keeps the form'), (await page.textContent('#ask-result h2')) === 'We could not match that to something we build.' && (await page.isVisible('#ask-enquiry')));
  await shot('result-no-match');

  // 9. Contrast of the small text.
  await page.locator('#ask-enquiry [data-ask-restart]').click();
  for (const [what, sel, pseudo] of [['help text', '#ask-help'], ['counter', '#ask-count'], ['old quiz link', '#ask-form a.quiz-back'], ['placeholder', '#ask-text', '::placeholder'], ['legal line', '#ask-form .form-legal']]) {
    const ratio = await contrastOf(page, sel, pseudo);
    check(tag(`contrast ${what} at least 4.5:1`), ratio >= 4.5, `${ratio}:1`);
  }
  check(tag('no script errors'), errors.length === 0, errors.slice(0, 3).join(' | '));
  await context.close();
}

// 10. Keyboard only, desktop.
{
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  await context.route(/www\.google\.com\/recaptcha\/api\.js/, (route) => route.fulfill({ contentType: 'text/javascript', body: STUB }));
  const page = await context.newPage();
  const queue = [{ body: QUESTION }, { body: RESULT }];
  await page.route('**/api/quiz', (route) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(queue.shift().body) }));
  await page.goto(`${BASE}/quiz`, { waitUntil: 'networkidle' });
  const focused = () => page.evaluate(() => {
    const el = document.activeElement;
    const cs = getComputedStyle(el);
    return { id: el.id, tag: el.tagName, text: (el.textContent || el.getAttribute('value') || '').trim().slice(0, 40), ring: cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0 || cs.boxShadow !== 'none' };
  });
  let f;
  for (let n = 0; n < 40; n++) {
    await page.keyboard.press('Tab');
    f = await focused();
    if (f.id === 'ask-text') break;
  }
  check('keyboard: Tab reaches the box', f.id === 'ask-text');
  check('keyboard: the box shows focus', f.ring);
  await page.keyboard.type('Our invoices and bank feed never match in Xero');
  await page.keyboard.press('Tab');
  f = await focused();
  check('keyboard: Tab goes to the send button, with a focus ring', f.id === 'ask-send' && f.ring);
  await page.screenshot({ path: join(out, 'keyboard-1-send-focused.png') });
  await page.keyboard.press('Enter');
  await page.waitForSelector('#ask-follow:not([hidden])');
  await page.keyboard.press('Tab');
  f = await focused();
  check('keyboard: Tab from the question lands on the first answer', f.tag === 'INPUT');
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(400);
  check('keyboard: arrow keys move between answers without sending', await page.isVisible('#ask-follow'));
  await page.screenshot({ path: join(out, 'keyboard-2-answer-focused.png') });
  await page.keyboard.press('Enter');
  await page.waitForSelector('#ask-result:not([hidden])');
  f = await focused();
  check('keyboard: Enter sends the answer; focus on the result heading', f.tag === 'H2');
  await page.keyboard.press('Tab');
  f = await focused();
  check('keyboard: next Tab reaches the first product link', f.tag === 'A', f.text);
  await context.close();
}

// 11. JavaScript off.
{
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto(`${BASE}/quiz`);
  const n = await page.evaluate(() => ({ form: !!document.querySelector('#ask-form')?.hidden }));
  const text = await page.textContent('.quiz-noscript');
  const links = await page.locator('.quiz-noscript a').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
  check('JS off: box hidden, message with email, contact and classic quiz', n.form && text.includes('needs JavaScript') && links.includes(`mailto:${site.email}`) && links.includes('/quiz/classic') && links.some((h) => h.startsWith('/contact')), links.join(' '));
  await page.screenshot({ path: join(out, 'phone-noscript.png') });
  await context.close();
}

// 12. The classic quiz still loads and talks to its own endpoint.
{
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${BASE}/quiz/classic`, { waitUntil: 'networkidle' });
  const q = await page.locator('.quiz-q').first().textContent();
  check('classic quiz at /quiz/classic loads its first question', !!q && errors.length === 0, q?.trim().slice(0, 50));
  await page.screenshot({ path: join(out, 'classic.png') });
  await context.close();
}

await browser.close();
writeFileSync(join(out, 'results.json'), JSON.stringify(results, null, 2));
const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length} of ${results.length} checks passed. Screenshots in shots/quiz-one-box/.`);
process.exit(failed.length ? 1 : 0);
