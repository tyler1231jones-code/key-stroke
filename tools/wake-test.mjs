// node tools/wake-test.mjs   (after `npm run build`)
//
// The cursor wake, in a real browser: a faint trail over the page.
//   - on another page a mouse moving over bare ground draws the wake, behind
//     the page's content, and it rests; a mouse moving over a card or over
//     text draws nothing
//   - it rests (canvas hidden, no frames) a few seconds after the mouse stops
//   - on the homepage nothing starts it but a mouse, and a mouse in the hero
//     draws no wake (the hero has its own glass trail, src/glass/); below the
//     hero the wake is drawn
//   - it does not start on a touch screen, with reduced motion, on a light
//     page or on an onboarding form
// Pages are opened with ?debug. Pictures go to shots/wake/. Exits 1 on a
// failure.
import { mkdir } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { serve, launch } from './shots.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'shots', 'wake');
await mkdir(out, { recursive: true });
const { server, url } = await serve();
const browser = await launch();
const failures = [];
const ok = (cond, what) => {
  if (!cond) failures.push(what);
  console.log(`${cond ? '  ok  ' : '  FAIL'} ${what}`);
};
/** The hero's wake by default; the page's with `which` = 'page'. */
const state = (page, which = 'hero') =>
  page.evaluate((w) => {
    const c = document.querySelector(w === 'page' ? 'canvas.wake-page' : 'canvas.wake:not(.wake-page)');
    return { exists: Boolean(c), visible: c ? getComputedStyle(c).visibility === 'visible' : false, any: document.querySelectorAll('canvas.wake').length };
  }, which);
/** The brightest any pixel of a region became between two screenshots, 0 to 255. */
async function brightest(a, b, region) {
  const raw = async (png) => sharp(png).extract(region).greyscale().raw().toBuffer();
  const [x, y] = await Promise.all([raw(a), raw(b)]);
  let most = 0;
  for (let i = 0; i < x.length; i++) most = Math.max(most, y[i] - x[i]);
  return most;
}
/** A hand-like path: a curve across the page, in small steps. */
async function sweep(page, from, to, steps = 28, bend = 90) {
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    await page.mouse.move(from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t + Math.sin(t * Math.PI) * bend);
    await page.waitForTimeout(14);
  }
}
/** How much of a region of two screenshots differs, 0 to 1. */
async function changed(a, b, region) {
  const raw = async (png) => sharp(png).extract(region).greyscale().raw().toBuffer();
  const [x, y] = await Promise.all([raw(a), raw(b)]);
  let n = 0;
  for (let i = 0; i < x.length; i++) if (Math.abs(x[i] - y[i]) > 6) n++;
  return n / x.length;
}
const sheet = async (files, name) => {
  const w = 720;
  const h = 450;
  const comps = await Promise.all(files.map(async (input, i) => ({ input: await sharp(input).resize(w, h).toBuffer(), left: (i % 2) * (w + 8), top: Math.floor(i / 2) * (h + 8) })));
  await sharp({ create: { width: 2 * (w + 8), height: Math.ceil(files.length / 2) * (h + 8), channels: 3, background: '#ffffff' } }).composite(comps).jpeg({ quality: 86 }).toFile(join(out, name));
};

/* ---------- A desktop with a mouse ---------- */
console.log('\ndesktop');
{
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));

  // Another page: the page's wake, and no hero's.
  await page.goto(`${url}/services?debug`, { waitUntil: 'load' });
  await page.waitForTimeout(600);
  const before = await page.screenshot();
  // On a card, and on the words in it: nothing. The wake is for the background only.
  const card = await page.evaluate(() => {
    const r = document.querySelector('main .card').getBoundingClientRect();
    return [r.left + 30, r.top + 30, r.right - 30, Math.min(r.bottom - 30, window.innerHeight - 40)];
  });
  await sweep(page, [card[0], card[1]], [card[2], card[3]], 30, 0);
  await page.waitForTimeout(300);
  let s = await state(page, 'page');
  ok(!s.visible, 'a mouse moving over a card draws nothing');
  const head = await page.evaluate(() => {
    const r = document.querySelector('main h1').getBoundingClientRect();
    return [r.left + 10, r.top + r.height / 2, r.left + Math.min(r.width, 300), r.top + r.height / 2];
  });
  await sweep(page, [head[0], head[1]], [head[2], head[3]], 20, 0);
  await page.waitForTimeout(300);
  ok(!(await state(page, 'page')).visible, 'nor does one moving over a heading');
  // Down the page margin, where there is only ground.
  await sweep(page, [30, 200], [44, 820], 30, 0);
  await page.waitForTimeout(300);
  s = await state(page, 'page');
  ok(s.exists && s.visible && s.any === 1, 'on another page a mouse moving over bare ground draws the page\'s wake');
  const other = await page.screenshot({ path: join(out, 'services-trail.png') });
  const whole = { left: 0, top: 80, width: 200, height: 800 };
  ok((await changed(before, other, whole)) > 0.01, 'it can be seen');
  const under = await page.evaluate(() => {
    const c = document.querySelector('canvas.wake-page');
    const wrap = document.querySelector('main .wrap');
    return Number(getComputedStyle(c).zIndex) < Number(getComputedStyle(wrap).zIndex);
  });
  ok(under, 'its canvas is under the page\'s content');
  ok((await page.evaluate(() => document.elementFromPoint(300, 300)?.tagName)) !== 'CANVAS', 'it takes no clicks from the page');
  await page.waitForTimeout(5200);
  ok(!(await state(page, 'page')).visible, 'it rests once the mouse stops');

  // The homepage. Nothing starts the wake but a mouse.
  await page.goto(`${url}/?debug`, { waitUntil: 'load' });
  await page.waitForTimeout(3000);
  ok((await state(page)).any === 0 && !(await state(page, 'page')).visible, 'the homepage starts no wake by itself');

  // A mouse across the hero: the glass draws its own trail there, and no wake is drawn.
  await sweep(page, [120, 200], [900, 600], 40, 70);
  await page.waitForTimeout(200);
  const hero = await page.screenshot({ path: join(out, 'home-hero.png') });
  ok(!(await state(page)).visible && !(await state(page, 'page')).visible, 'a mouse in the hero draws no wake');

  // Below the hero: the page's wake.
  await page.mouse.wheel(0, 1400);
  await page.waitForTimeout(1800);
  await page.mouse.move(60, 860);
  await page.waitForTimeout(5200);
  const belowClean = await page.screenshot();
  await sweep(page, [30, 250], [44, 820], 26, 0);
  await page.waitForTimeout(200);
  ok((await state(page, 'page')).visible, 'below the hero the page\'s wake is drawn');
  const below = await page.screenshot({ path: join(out, 'home-below.png') });
  ok((await brightest(belowClean, below, { left: 0, top: 80, width: 200, height: 800 })) > 4, 'it can be seen');
  ok(errors.length === 0, `no script errors${errors.length ? `: ${errors.slice(0, 3).join(' | ')}` : ''}`);
  await sheet([hero, below], 'sheet.jpg');
  await context.close();
}

/* ---------- Where there must be no wake ---------- */
console.log('\nno wake');
for (const [label, options, route = ''] of [
  ['a touch screen', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }],
  ['reduced motion', { viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' }],
  ['a light page', { viewport: { width: 1440, height: 900 } }, 'counting'],
  ['an onboarding form', { viewport: { width: 1440, height: 900 } }, 'onboard'],
]) {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  await page.goto(`${url}/${route}`, { waitUntil: 'load' });
  await page.waitForTimeout(900);
  if (options.hasTouch) {
    await page.touchscreen.tap(200, 500);
  } else {
    await sweep(page, [200, 300], [900, 500], 12);
  }
  await page.waitForTimeout(1800);
  ok((await state(page)).any === 0, `no wake with ${label}`);
  await context.close();
}

await browser.close();
server.close();
console.log(failures.length ? `\n${failures.length} problem(s).` : '\nAll wake checks passed.');
process.exit(failures.length ? 1 : 0);
