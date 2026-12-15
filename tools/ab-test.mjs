// node tools/ab-test.mjs   (after `npm run build`)
//
// The homepage A/B test (docs/ab-homepage.md) in Microsoft Edge, against the
// built site:
//   - a browser driven by a program gets version A unless it asks for B
//   - ?ab=b gives B, and the tab keeps it through a reload and a visit to
//     another page and back; ?ab=a switches back; any other ?ab= is ignored
//   - B never plays the intro, and does not mark it seen; A still plays it
//     when asked with ?intro
//   - with navigator.webdriver hidden, 200 fresh choices land 40% to 60% B
//   - with sessionStorage blocked the page still chooses and nothing throws
//   - the scripts that read the hero follow whichever hero is drawn: the hero
//     sequence, the 3D stage, the cursor wake and the phone bar
//   - every lead form sends homepage_version: a, b, or none
//   - no console errors
//
// Nothing reaches Formspree or Google: their addresses are answered here, in
// the browser, and the body that would have been sent is read. Until version
// B's hero is in the build, a plain stand-in #hero-b (and the contract's CSS)
// is put in the page so the scripts have something to follow.
//
// Exits 1 if anything fails.
import { chromium } from '@playwright/test';
import { serve, launch } from './shots.mjs';

const problems = [];
const ok = (cond, label, detail = '') => {
  if (cond) console.log(`  ok    ${label}`);
  else {
    problems.push(label);
    console.log(`  FAIL  ${label}${detail ? `: ${detail}` : ''}`);
  }
  return cond;
};
const info = (s) => console.log(`  info  ${s}`);
const section = (s) => console.log(`\n${s}`);

const { server, url } = await serve();
// Microsoft Edge, with the same software WebGL as tools/shots.mjs; Playwright's own browser if Edge is missing.
let which = 'Microsoft Edge';
const browser = await chromium
  .launch({ channel: 'msedge', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
  .catch(() => {
    which = 'Playwright\'s browser (Edge did not start)';
    return launch();
  });
info(`browser: ${which} ${browser.version()}`);

// Version B's hero, if the build has it yet.
const realB = /id="hero-b"/.test(await (await fetch(`${url}/`)).text());
info(realB ? 'the build has version B\'s hero (#hero-b)' : 'the build has no #hero-b yet: testing against a stand-in');

const DESKTOP = { viewport: { width: 1280, height: 900 } };
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const RECAPTCHA = 'window.grecaptcha={ready:function(c){c()},execute:function(){return Promise.resolve("test-token")}};';
const contexts = [];

/**
 * A browser context that cannot reach the outside world. Formspree is answered with a 200 and the body kept;
 * reCAPTCHA is a stub; anything else off this machine gets an empty answer and is listed.
 */
async function open({ size = DESKTOP, hide = false, block = false, bare = false, errors: watch = true } = {}) {
  // One page at a time: a finished page left open keeps drawing (version B's glass, the 3D stage), and under the
  // software renderer these tools use, that starves the page being tested.
  while (contexts.length) await contexts.pop().close().catch(() => {});
  const context = await browser.newContext(size);
  contexts.push(context);
  const sent = [];
  const outside = [];
  const errors = [];
  await context.route('**/*', (route) => {
    const req = route.request();
    const u = new URL(req.url());
    if (u.hostname === '127.0.0.1') {
      // The split test only needs the head script: everything else gets an empty answer, so 200 loads are quick.
      if (bare && req.resourceType() !== 'document') return route.fulfill({ status: 204, body: '' });
      return route.continue();
    }
    if (u.hostname === 'formspree.io' || u.hostname.endsWith('.formspree.io')) {
      sent.push({ url: req.url(), fields: fields(req.postData() ?? '') });
      return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"ok":true}' });
    }
    if (u.hostname === 'www.google.com' && u.pathname.startsWith('/recaptcha/')) {
      return route.fulfill({ status: 200, contentType: 'text/javascript', body: RECAPTCHA });
    }
    outside.push(req.url());
    return route.fulfill({ status: 204, body: '' });
  });
  // A visitor's browser: navigator.webdriver is false.
  if (hide) await context.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false, configurable: true }));
  // Storage blocked, as some privacy settings do: touching sessionStorage throws.
  if (block) {
    await context.addInitScript(() =>
      Object.defineProperty(window, 'sessionStorage', {
        get() { throw new DOMException('The operation is insecure.', 'SecurityError'); },
        configurable: true,
      }),
    );
  }
  if (!realB) {
    await context.addInitScript(() => {
      const css = '#hero-b{display:none} html[data-ab="b"] #hero-b{display:block;min-height:100svh} html[data-ab="b"] #hero{display:none}';
      const obs = new MutationObserver(() => {
        const hero = document.getElementById('hero');
        if (!hero || !document.head) return;
        obs.disconnect();
        const style = document.createElement('style');
        style.textContent = css;
        document.head.append(style);
        const b = document.createElement('section');
        b.id = 'hero-b';
        b.dataset.standIn = '';
        b.innerHTML = '<p class="display-l">Version B (a stand-in for the test)</p>';
        hero.after(b);
      });
      obs.observe(document, { childList: true, subtree: true });
      document.addEventListener('DOMContentLoaded', () => obs.disconnect());
    });
  }
  const page = await context.newPage();
  if (watch) {
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => {
      if (m.type() !== 'error') return;
      // The quiz asks the Worker for its result; this server has no Worker, so /api/quiz answers 404 here.
      if ((m.location()?.url ?? '').includes('/api/')) return;
      errors.push(m.text());
    });
  }
  return { context, page, sent, outside, errors };
}

/** The fields of a multipart/form-data body. */
function fields(body) {
  const out = {};
  for (const m of body.matchAll(/name="([^"]+)"\r\n\r\n([\s\S]*?)\r\n--/g)) out[m[1]] = m[2];
  return out;
}

const go = (page, path, waitUntil = 'domcontentloaded') => page.goto(url + path, { waitUntil });
const state = (page) =>
  page.evaluate(() => {
    const d = document.documentElement;
    let stored = null;
    let intro = null;
    try {
      stored = sessionStorage.getItem('ks-ab');
      intro = sessionStorage.getItem('ks-intro');
    } catch {}
    return { ab: d.dataset.ab ?? null, pitch: d.classList.contains('pitch-on'), stored, intro };
  });

/* ---------- The choice, for a browser driven by a program ---------- */
section('The choice, for a browser driven by a program');
{
  const { page, errors } = await open();
  let s;
  await go(page, '/');
  s = await state(page);
  ok(s.ab === 'a' && s.stored === 'a', 'the default is A', JSON.stringify(s));

  await go(page, '/?ab=b');
  s = await state(page);
  ok(s.ab === 'b' && s.stored === 'b', '?ab=b gives B and keeps it', JSON.stringify(s));
  await page.reload({ waitUntil: 'domcontentloaded' });
  ok((await state(page)).ab === 'b', 'B survives a reload');
  await go(page, '/');
  ok((await state(page)).ab === 'b', 'B survives going to / without ?ab');
  await go(page, '/services');
  s = await state(page);
  ok(s.ab === null && s.stored === 'b', 'another page has no data-ab and leaves the choice alone', JSON.stringify(s));
  await go(page, '/contact?ab=a');
  ok((await state(page)).stored === 'b', '?ab= on another page is ignored');
  await go(page, '/');
  ok((await state(page)).ab === 'b', 'B is still there after a visit to another page and back');

  for (const junk of ['x', 'B', 'bb', '']) {
    await go(page, `/?ab=${junk}`);
    s = await state(page);
    ok(s.ab === 'b' && s.stored === 'b', `?ab=${junk} is ignored (the tab keeps B)`, JSON.stringify(s));
  }
  await go(page, '/?ab=a');
  s = await state(page);
  ok(s.ab === 'a' && s.stored === 'a', '?ab=a switches back to A and keeps it', JSON.stringify(s));
  await go(page, '/');
  ok((await state(page)).ab === 'a', 'A is kept after switching back');
  await go(page, '/?ab=x');
  ok((await state(page)).ab === 'a', '?ab=x is ignored (the tab keeps A)');
  await go(page, '/?utm_source=x&ab=b&utm_medium=y');
  ok((await state(page)).ab === 'b', '?ab=b works among other parameters');
  ok(errors.length === 0, 'no console errors', errors.join(' | '));

  // Fresh tabs: a program always starts on A.
  let as = 0;
  for (let i = 0; i < 10; i++) {
    const p = await page.context().newPage();
    await p.goto(url + '/', { waitUntil: 'domcontentloaded' });
    if ((await state(p)).ab === 'a') as++;
    await p.close();
  }
  ok(as === 10, 'ten fresh tabs driven by a program all get A', `${as} of 10`);
}

/* ---------- The intro ---------- */
section('The intro (version A\'s)');
{
  const { page, errors } = await open();
  await go(page, '/?intro');
  let s = await state(page);
  ok(s.ab === 'a' && s.pitch, 'A plays the intro when asked with ?intro', JSON.stringify(s));
  await go(page, '/?ab=b&intro');
  s = await state(page);
  ok(s.ab === 'b' && !s.pitch, 'B does not play it, even when asked', JSON.stringify(s));
  ok(!(await page.evaluate(() => document.getElementById('pitch'))), 'B has no intro element left in the page');
  await go(page, '/?ab=a&intro');
  ok((await state(page)).pitch, 'switched back to A, ?intro plays it again');
  ok(errors.length === 0, 'no console errors', errors.join(' | '));
}
{
  // A visitor (webdriver hidden) who lands on B, then is switched to A in the same tab.
  const { page, errors } = await open({ hide: true });
  await go(page, '/?ab=b');
  let s = await state(page);
  ok(s.ab === 'b' && !s.pitch && s.intro === null, 'a visitor on B: no intro, and it is not marked seen', JSON.stringify(s));
  await go(page, '/?ab=a');
  s = await state(page);
  ok(s.ab === 'a' && s.pitch, 'the same tab switched to A gets A\'s intro the first time', JSON.stringify(s));
  await page.waitForTimeout(300);
  await go(page, '/');
  s = await state(page);
  ok(s.ab === 'a' && !s.pitch, 'and not again on the next view of A', JSON.stringify(s));
  ok(errors.length === 0, 'no console errors', errors.join(' | '));
}

/* ---------- The split, for visitors ---------- */
section('The split, for visitors (navigator.webdriver hidden)');
{
  const { page } = await open({ hide: true, bare: true, errors: false });
  await go(page, '/');
  ok(await page.evaluate(() => navigator.webdriver === false), 'navigator.webdriver reads false');
  const N = 200;
  let b = 0;
  let other = 0;
  for (let i = 0; i < N; i++) {
    await page.evaluate(() => sessionStorage.clear());
    await page.reload({ waitUntil: 'domcontentloaded' });
    const s = await state(page);
    if (s.ab === 'b') b++;
    else if (s.ab !== 'a') other++;
    if (s.stored !== s.ab) other++;
  }
  ok(other === 0, 'every load chose a or b and stored it', `${other} odd`);
  ok(b >= 0.4 * N && b <= 0.6 * N, `${N} fresh choices: ${b} B (${((100 * b) / N).toFixed(1)}%), within 40% to 60%`);
}

/* ---------- Blocked storage ---------- */
section('Blocked sessionStorage');
{
  const { page, errors } = await open({ block: true });
  await go(page, '/', 'load');
  ok(await page.evaluate(() => { try { void sessionStorage; return false; } catch { return true; } }), 'sessionStorage really throws');
  ok((await state(page)).ab === 'a', 'a program still gets A');
  await go(page, '/?ab=b', 'load');
  ok((await state(page)).ab === 'b', '?ab=b still gives B for that view');
  await page.waitForTimeout(600);
  ok(errors.length === 0, 'nothing throws, no console errors', errors.join(' | '));
}
{
  const { page, errors } = await open({ block: true, hide: true });
  await go(page, '/', 'load');
  const s = await state(page);
  ok(s.ab === 'a' || s.ab === 'b', `a visitor still gets a version (${s.ab})`);
  await page.waitForTimeout(600);
  ok(errors.length === 0, 'nothing throws, no console errors', errors.join(' | '));
}

/* ---------- The scripts that read the hero ---------- */
section('The scripts that read the hero follow whichever hero is drawn');
const chunk = (re) => (page) => {
  const seen = [];
  page.on('request', (r) => { if (re.test(new URL(r.url()).pathname)) seen.push(r.url()); });
  return seen;
};
const bootChunk = chunk(/^\/_astro\/boot\.[^/]+\.js$/);
const wakeChunk = chunk(/^\/_astro\/engine\.[^/]+\.js$/);
for (const v of ['a', 'b']) {
  const { page, errors } = await open();
  const boots = bootChunk(page);
  const wakes = wakeChunk(page);
  await go(page, `/?ab=${v}`, 'load');
  await page.waitForTimeout(2600);
  const r = await page.evaluate(() => {
    const drawn = (id) => { const el = document.getElementById(id); return Boolean(el && el.getClientRects().length); };
    const strip = document.querySelector('.hero-strip');
    const gl = document.createElement('canvas').getContext('webgl2');
    return {
      a: drawn('hero'),
      b: drawn('hero-b'),
      stripStyled: Boolean(strip && strip.getAttribute('style')),
      mouse: matchMedia('(hover: hover) and (pointer: fine)').matches,
      gl: Boolean(gl && (gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'))),
      wakes: document.querySelectorAll('canvas.wake').length,
    };
  });
  const V = v.toUpperCase();
  ok(v === 'a' ? r.a && !r.b : !r.a && r.b, `${V}: only ${v === 'a' ? '#hero' : '#hero-b'} is drawn`, JSON.stringify(r));
  if (v === 'a') {
    ok(r.stripStyled, 'A: the hero sequence is wired (the counter strip is driven)');
    ok(boots.length > 0, 'A: the 3D stage is fetched');
    if (r.mouse) ok(wakes.length > 0, 'A: the wake is fetched once the page is quiet, ready for the hero\'s greeting');
  } else {
    ok(!r.stripStyled, 'B: version A\'s hero sequence is not wired');
    ok(boots.length === 0, 'B: the 3D stage is not fetched (no scene is drawn)', boots.join(', '));
    if (r.mouse) {
      ok(wakes.length === 0, 'B: the wake waits for the mouse, as on other pages', wakes.join(', '));
      await page.mouse.move(400, 300);
      await page.mouse.move(640, 420, { steps: 8 });
      await page.waitForTimeout(900);
      ok(wakes.length > 0, 'B: the wake is fetched at the first mouse movement');
      const n = await page.evaluate(() => document.querySelectorAll('canvas.wake').length);
      if (r.gl) ok(n === 0, 'B: no wake is drawn over version B\'s hero', `${n} wake canvas(es)`);
      else info('no WebGL2 float target here, so the wake cannot draw at all: the check that it stays off B\'s hero is not meaningful');
    }
  }
  ok(errors.length === 0, `${V}: no console errors`, errors.join(' | '));
}
for (const v of ['a', 'b']) {
  const { page, errors } = await open({ size: PHONE });
  await go(page, `/?ab=${v}`, 'load');
  await page.waitForTimeout(700);
  const V = v.toUpperCase();
  const at = () => page.evaluate(() => document.querySelector('[data-cta-bar]')?.classList.contains('is-on') ?? null);
  ok((await at()) === false, `${V}, phone: the bar at the foot is down on the first screen`);
  await page.evaluate(() => {
    const hero = ['hero', 'hero-b'].map((id) => document.getElementById(id)).find((el) => el && el.getClientRects().length);
    const r = hero.getBoundingClientRect();
    window.scrollTo({ top: r.bottom + window.scrollY + 80, behavior: 'instant' });
  });
  // Wait for the bar rather than a fixed time: under the software renderer a busy page can take longer than 800 ms.
  await page.waitForFunction(() => document.querySelector('[data-cta-bar]')?.classList.contains('is-on'), null, { timeout: 8_000 }).catch(() => {});
  ok((await at()) === true, `${V}, phone: the bar comes up once the hero has scrolled past`);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await page.waitForFunction(() => !document.querySelector('[data-cta-bar]')?.classList.contains('is-on'), null, { timeout: 8_000 }).catch(() => {});
  ok((await at()) === false, `${V}, phone: and goes down again at the top`);
  ok(errors.length === 0, `${V}, phone: no console errors`, errors.join(' | '));
}

/* ---------- The lead forms ---------- */
section('Every lead form sends homepage_version');
const FORMS = [
  { path: '/contact', id: 'contact-form' },
  { path: '/audit', id: 'audit-form' },
  { path: '/savers', id: 'savers-form' },
  // The classic quiz's form. The one-box quiz's form (/quiz, #ask-contact) is the same EnquiryForm, wired by the same
  // src/scripts/forms.ts, but it shows only after the Worker answers, and this server has no Worker.
  { path: '/quiz/classic#r=a.c.ab.c.d.c.c.a.b', id: 'quiz-contact' },
];
// Reduced motion keeps the 3D stage off: under the software renderer these tools use, the audit page's live scene
// takes so long a frame that Playwright's "is it still moving" check before typing never settles. The forms
// themselves behave the same either way.
const QUIET = { ...DESKTOP, reducedMotion: 'reduce' };
for (const version of ['a', 'b', 'none']) {
  const { page, sent, outside, errors } = await open({ size: QUIET });
  if (version !== 'none') await go(page, `/?ab=${version}`, 'load');
  for (const f of FORMS) {
    await go(page, f.path, 'load');
    const before = sent.length;
    await page.fill(`#${f.id} [name="name"]`, 'Test Person', { timeout: 25_000 });
    await page.fill(`#${f.id} [name="email"]`, 'test.person@example.com');
    await page.click(`#${f.id} .form-submit`);
    await page.waitForFunction((id) => document.getElementById(id)?.hidden === true, f.id, { timeout: 10_000 }).catch(() => {});
    const body = sent.slice(before).at(-1)?.fields;
    ok(body?.homepage_version === version, `${f.path.split('#')[0]} (${f.id}), after ${version === 'none' ? 'no homepage' : `version ${version.toUpperCase()}`}: homepage_version=${body?.homepage_version ?? '(nothing sent)'}`);
  }
  ok(outside.length === 0, `${version}: no other request left the machine`, outside.join(', '));
  ok(errors.length === 0, `${version}: no console errors`, errors.join(' | '));
}
{
  // Storage blocked: the tab cannot say which homepage it saw.
  const { page, sent, errors } = await open({ size: QUIET, block: true });
  await go(page, '/?ab=b', 'load');
  await go(page, '/contact', 'load');
  await page.fill('#contact-form [name="name"]', 'Test Person');
  await page.fill('#contact-form [name="email"]', 'test.person@example.com');
  await page.click('#contact-form .form-submit');
  await page.waitForFunction(() => document.getElementById('contact-form')?.hidden === true, null, { timeout: 10_000 }).catch(() => {});
  ok(sent.at(-1)?.fields?.homepage_version === 'none', `storage blocked: the form still sends, with homepage_version=${sent.at(-1)?.fields?.homepage_version ?? '(nothing sent)'}`);
  ok(errors.length === 0, 'storage blocked: no console errors', errors.join(' | '));
}

for (const c of contexts) await c.close().catch(() => {});
await browser.close();
server.close();
if (problems.length) {
  console.log(`\n${problems.length} problem(s).`);
  process.exit(1);
}
console.log('\nab-test passed.');
