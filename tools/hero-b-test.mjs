// node tools/hero-b-test.mjs            run after `npm run build`
// node tools/hero-b-test.mjs --no-fps   skip the frame-rate run (it opens a visible Edge window)
//
// Version B of the homepage hero (docs/ab-homepage.md). First the files: public/media/hero-b/ holds the two videos
// and the poster, and nothing else (the reveal is drawn from the same video, not from a second file). Then in
// Microsoft Edge, at 1440x900 and on a phone (390x844, touch):
//   - the load-in: the copy arriving (0.2 and 0.8 seconds after the first paint), the demonstration stroke
//     part-way (the load sweep), and the hero at rest once it has drained
//   - at rest there is no trail: before the demonstration, after it, and with the pointer resting
//   - the demonstration runs under a pointer that has not moved (Edge sends a pointermove at load under a resting
//     cursor), and is skipped once the pointer really moves
//   - a desktop: no more than 60 frames a second, at rest (where only the footage's frames are drawn) and while a
//     stroke is drawn; a mouse stroke over the keyboard (shot part-way), which drains to nothing within about 2
//     seconds; a stroke
//     across the copy, which leaves the copy's box and the band of its rows clear to the screen's edge; a click's
//     keystroke ring; the mouse moving while the hero is off screen draws nothing when it comes back
//   - "Pause motion": next in the tab order after the hero's buttons, a visible focus, 4.5:1 or better, clear of
//     the copy; it pauses the footage (desktop, by keyboard) and the strokes that draw themselves (phone)
//   - a phone: a touch drag paints (shot part-way), a drag up the hero still scrolls the page, a tap sends a
//     keystroke ring, and with nobody touching it a stroke draws itself after 8 seconds, no more than three times a
//     page view
//   - off screen nothing is drawn and the video waits
//   - contrast: the type hidden, the brightest pixel behind the headline, the sentence and the header over the
//     footage's loop, with strokes crossing the copy the whole time, against the type's own colour
//   - the reveal is the footage's own frame, distorted (desktop and phone): with the footage paused, the same place
//     is shot at rest, inside a stroke, and at rest again on a frame half a loop away. Block by block (the scale
//     the corruption moves things at), the picture inside the glass follows the frame at that place closely, and
//     clearly more than it follows the other frame; pixel by pixel it follows it much less than the footage at
//     rest follows itself, so it is distorted, not a copy. A close crop of the glass's edge is saved
//   - Data Saver: no video is fetched, and the glass is live over the poster
//   - a refused autoplay (as iOS in Low Power Mode does): the footage waits, is not shown as playing, the glass
//     works over the poster meanwhile, and the footage plays at the next tap or click
//   - reduced motion: no video, no trail, one still frame, no button; no WebGL2: the footage and a CSS shade, with
//     the button; a lost WebGL context, where the video as it is shows the same frame the canvas did, then
//     restored
//   - version A (nothing forced): no request for anything in /media/hero-b/ or for the glass's chunk
//   - no console errors in any of these
//   - frame rate in a visible Edge window with the GPU, at 1440x900: 60 a second while a trail is drawn for 5
//     seconds (the display may run faster), and only the footage's frames at rest
// The trail is read through window.__hb, which the hero sets up only in a browser driven by a program; the wait
// before a stroke draws itself is shortened (window.__hbIdle) only where three of them are counted.
// Screenshots go to shots/hero-b/. Exits 1 if anything fails.
import { chromium } from '@playwright/test';
import { mkdir, readdir, readFile, rm, stat } from 'node:fs/promises';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { serve } from './shots.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'shots', 'hero-b');
const args = process.argv.slice(2);
const problems = [];
const bad = (s) => {
  problems.push(s);
  console.log(`  FAIL ${s}`);
};
const note = (s) => console.log(s);

const SIZES = {
  desktop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
  phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
};
// The type over the hero: --ink-inverse and --ink, #e6eaee.
const TEXT = '#e6eaee';
// Where the glass begins (the trail's strength): below this, nothing is drawn.
const EDGE = 0.1;
// The most frames a second the hero may draw, with a little room for the clock.
const CAP = 62;
// The video each size plays (tools/hero-b-encode.mjs), and everything public/media/hero-b/ should hold.
const VIDEO = { desktop: 'keys-1080.mp4', phone: 'keys-720.mp4' };
const MEDIA_FILES = ['keys-1080.mp4', 'keys-720.mp4', 'keys-poster.jpg', 'keys-poster.webp'];
const media = join(root, 'public', 'media', 'hero-b');

// Asks for version B in every page of the context, in case the head script's pick is ever skipped.
const FORCE_B = () => {
  const set = () => {
    const d = document.documentElement;
    if (!d) return false;
    d.dataset.ab = 'b';
    return true;
  };
  if (!set()) new MutationObserver((_, o) => { if (set()) o.disconnect(); }).observe(document, { childList: true });
};
const NO_WEBGL = () => {
  const get = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
    if (type === 'webgl2' || type === 'webgl' || type === 'experimental-webgl') return null;
    return get.call(this, type, ...rest);
  };
};
const SAVE_DATA = () => {
  Object.defineProperty(Navigator.prototype, 'connection', {
    configurable: true,
    get: () => ({ saveData: true, effectiveType: '4g', addEventListener() {}, removeEventListener() {} }),
  });
};
// The first play() is refused, as iOS in Low Power Mode refuses autoplay.
const REFUSE_PLAY = () => {
  const real = HTMLMediaElement.prototype.play;
  let refused = false;
  HTMLMediaElement.prototype.play = function (...a) {
    if (!refused) {
      refused = true;
      return Promise.reject(new DOMException('The request is not allowed by the user agent.', 'NotAllowedError'));
    }
    return real.apply(this, a);
  };
};

const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const lum = (r, g, b) => 0.2126 * lin(r / 255) + 0.7152 * lin(g / 255) + 0.0722 * lin(b / 255);
const hexLum = (h) => lum(parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16));
const ratio = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
const textLum = hexLum(TEXT);
const rgbLum = (s) => {
  const [r, g, b] = s.match(/[\d.]+/g).map(Number);
  return lum(r, g, b);
};

/** The brightest relative luminance in a PNG, and the 99.9th percentile (one stray pixel aside). */
async function brightest(png) {
  const { data, info } = await sharp(png).raw().toBuffer({ resolveWithObject: true });
  const vals = new Float32Array(info.width * info.height);
  let max = 0;
  for (let i = 0, j = 0; i < data.length; i += info.channels, j++) {
    const l = lum(data[i], data[i + 1], data[i + 2]);
    vals[j] = l;
    if (l > max) max = l;
  }
  vals.sort();
  return { max, p999: vals[Math.floor(vals.length * 0.999)] };
}

function watch(page, label) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  return () => {
    if (errors.length) bad(`${label}: console errors:\n    ${[...new Set(errors)].join('\n    ')}`);
    else note(`  ${label}: no console errors`);
  };
}

/** Milliseconds since the first paint. */
const sincePaint = (page) =>
  page.evaluate(() => {
    const p = performance.getEntriesByName('first-contentful-paint')[0] ?? performance.getEntriesByName('first-paint')[0];
    return p ? performance.now() - p.startTime : -1;
  });
const untilPaint = (page, ms) =>
  page.waitForFunction(
    (t) => {
      const p = performance.getEntriesByName('first-contentful-paint')[0] ?? performance.getEntriesByName('first-paint')[0];
      return p && performance.now() - p.startTime >= t;
    },
    ms,
    { polling: 16, timeout: 20000 },
  );
async function shootAt(page, ms, file) {
  await untilPaint(page, ms);
  const at = await sincePaint(page);
  await page.screenshot({ path: join(out, file) });
  return at;
}

const hb = (page) => page.evaluate(() => window.__hb.state());
const maskSum = (page) => page.evaluate(() => window.__hb.maskSum());
/** How long the trail takes to drain to nothing, polled every 100 ms (ms; -1 if it has not within `most`). */
async function drain(page, most = 4000) {
  const t0 = Date.now();
  while (Date.now() - t0 < most) {
    if ((await maskSum(page)) === 0) return Date.now() - t0;
    await page.waitForTimeout(100);
  }
  return -1;
}
/** Frames drawn a second while `during` runs (or for `ms` if it is a number). */
async function rate(page, during) {
  const a = await page.evaluate(() => ({ f: document.querySelector('.hb-canvas').hbFrames ?? 0, t: performance.now() }));
  if (typeof during === 'number') await page.waitForTimeout(during);
  else await during();
  const b = await page.evaluate(() => ({ f: document.querySelector('.hb-canvas').hbFrames ?? 0, t: performance.now() }));
  return (b.f - a.f) / ((b.t - a.t) / 1000);
}

/** A mouse stroke along f(t), t from 0 to 1, a move every 16 ms; `mid` runs two thirds of the way along. */
async function mouseStroke(page, f, moves = 24, mid = null) {
  const [x0, y0] = f(0);
  await page.mouse.move(x0, y0);
  for (let i = 1; i <= moves; i++) {
    const [x, y] = f(i / moves);
    await page.mouse.move(x, y);
    await page.waitForTimeout(16);
    if (mid && i === Math.round(moves * 0.67)) await mid();
  }
}
/** A touch drag along f(t), through the DevTools protocol, so the browser treats it as a finger. */
async function touchStroke(cdp, page, f, moves = 16, end = true, mid = null) {
  const pt = (t) => {
    const [x, y] = f(t);
    return [{ x: Math.round(x), y: Math.round(y) }];
  };
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(0) });
  for (let i = 1; i <= moves; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt(i / moves) });
    await page.waitForTimeout(16);
    if (mid && i === Math.round(moves * 0.67)) await mid();
  }
  if (end) await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

/** The brightest background behind the headline, the sentence and the header, with the type hidden. */
async function sampleContrast(page, samples, every, label, cross) {
  await page.addStyleTag({ content: '#hero-b .hb-h, #hero-b .hb-lede { color: transparent !important; } .bar .wrap { visibility: hidden !important; }' });
  const regions = await page.evaluate(() => {
    const r = (el) => {
      const b = el.getBoundingClientRect();
      return { x: Math.max(0, b.left), y: Math.max(0, b.top), width: Math.min(innerWidth, b.right) - Math.max(0, b.left), height: b.height };
    };
    return { headline: r(document.querySelector('.hb-h')), sentence: r(document.querySelector('.hb-lede')), header: r(document.querySelector('.bar')) };
  });
  const worst = { headline: 0, sentence: 0, header: 0 };
  const worstP = { headline: 0, sentence: 0, header: 0 };
  for (let i = 0; i < samples; i++) {
    if (cross) await cross(i);
    for (const [name, clip] of Object.entries(regions)) {
      if (clip.width < 1 || clip.height < 1) continue;
      const png = await page.screenshot({ clip });
      const { max, p999 } = await brightest(png);
      worst[name] = Math.max(worst[name], max);
      worstP[name] = Math.max(worstP[name], p999);
    }
    await page.waitForTimeout(every);
  }
  for (const name of Object.keys(worst)) {
    const r = ratio(textLum, worst[name]);
    const line = `  ${label} ${name}: brightest background L=${worst[name].toFixed(3)} (99.9%: ${worstP[name].toFixed(3)}), contrast ${r.toFixed(2)}:1 over ${samples} frames`;
    if (r < 4.5) bad(line);
    else note(line);
  }
  return worst;
}

async function layoutCheck(page, label) {
  const r = await page.evaluate(() => {
    const hero = document.getElementById('hero-b').getBoundingClientRect();
    const copy = document.querySelector('.hb-copy').getBoundingClientRect();
    const bar = document.querySelector('.bar').getBoundingClientRect();
    const keys = [...document.querySelectorAll('.hb-keys .key')].map((k) => k.getBoundingClientRect());
    return {
      sideways: document.documentElement.scrollWidth - innerWidth,
      heroVisible: getComputedStyle(document.getElementById('hero-b')).display !== 'none',
      aHidden: getComputedStyle(document.getElementById('hero')).display === 'none',
      copyTop: copy.top, copyBottom: copy.bottom, copyLeft: copy.left, copyRight: copy.right,
      heroBottom: hero.bottom, heroHeight: hero.height, barBottom: bar.bottom,
      keysBottom: Math.max(...keys.map((k) => k.bottom)), vh: innerHeight, vw: innerWidth,
    };
  });
  if (!r.heroVisible || !r.aHidden) bad(`${label}: B's hero is not shown in place of A's`);
  if (r.sideways > 0) bad(`${label}: the page scrolls sideways by ${r.sideways}px`);
  if (r.copyTop < r.barBottom) bad(`${label}: the copy runs under the header`);
  if (r.copyBottom > r.heroBottom + 0.5) bad(`${label}: the copy overflows the hero`);
  if (r.copyLeft < -0.5 || r.copyRight > r.vw + 0.5) bad(`${label}: the copy is cut off at the side`);
  if (r.keysBottom > r.vh) bad(`${label}: the buttons are below the first screen`);
  note(`  ${label}: hero ${Math.round(r.heroHeight)}px under a ${Math.round(r.barBottom)}px header; copy ${Math.round(r.copyTop)}-${Math.round(r.copyBottom)}, buttons end at ${Math.round(r.keysBottom)} of ${r.vh}`);
}

/** The pause button: shown, clear of the copy and the header, on the first screen, and its contrast. */
async function buttonCheck(page, label) {
  const r = await page.evaluate(() => {
    const b = document.querySelector('.hb-pause');
    const s = getComputedStyle(b);
    const box = b.getBoundingClientRect();
    const copy = document.querySelector('.hb-copy').getBoundingClientRect();
    const bar = document.querySelector('.bar').getBoundingClientRect();
    const hit = (a, c) => a.left < c.right && c.left < a.right && a.top < c.bottom && c.top < a.bottom;
    return {
      hidden: b.hidden || s.display === 'none',
      color: s.color, bg: s.backgroundColor, font: s.fontFamily, pressed: b.getAttribute('aria-pressed'), text: b.textContent.trim(),
      box: { l: Math.round(box.left), t: Math.round(box.top), r: Math.round(box.right), b: Math.round(box.bottom), w: Math.round(box.width), h: Math.round(box.height) },
      onCopy: hit(box, copy), underBar: box.top < bar.bottom, onScreen: box.left >= 0 && box.right <= innerWidth && box.bottom <= innerHeight,
    };
  });
  if (r.hidden) {
    bad(`${label}: the pause button is not shown`);
    return r;
  }
  const c = ratio(rgbLum(r.color), rgbLum(r.bg));
  note(`  ${label}: "${r.text}" (aria-pressed ${r.pressed}) at ${r.box.l},${r.box.t} ${r.box.w}x${r.box.h}, ${r.font.split(',')[0]}, contrast ${c.toFixed(2)}:1`);
  if (c < 4.5) bad(`${label}: the pause button's contrast is ${c.toFixed(2)}:1`);
  if (r.onCopy) bad(`${label}: the pause button overlaps the copy`);
  if (r.underBar) bad(`${label}: the pause button is under the header`);
  if (!r.onScreen) bad(`${label}: the pause button is not on the first screen`);
  if (!/Mono/.test(r.font)) bad(`${label}: the pause button is not in the data font (${r.font})`);
  if (r.box.h < 24 || r.box.w < 24) bad(`${label}: the pause button is smaller than 24x24`);
  return r;
}

/* ---------- Pictures compared ---------- */

/** A PNG as luminance (0..255), one number a pixel. */
async function grey(png) {
  const { data, info } = await sharp(png).raw().toBuffer({ resolveWithObject: true });
  const L = new Float64Array(info.width * info.height);
  for (let i = 0, j = 0; i < data.length; i += info.channels, j++) L[j] = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
  return { w: info.width, h: info.height, L };
}
/** The mean of each c x c block of a picture (whole blocks only). */
function blocks({ w, h, L }, c) {
  const cols = Math.floor(w / c);
  const rows = Math.floor(h / c);
  const m = new Float64Array(cols * rows);
  for (let by = 0; by < rows; by++) {
    for (let bx = 0; bx < cols; bx++) {
      let s = 0;
      for (let y = 0; y < c; y++) for (let x = 0; x < c; x++) s += L[(by * c + y) * w + bx * c + x];
      m[by * cols + bx] = s / (c * c);
    }
  }
  return m;
}
/** Pearson's correlation of two equal-length lists. */
function corr(a, b) {
  let ma = 0;
  let mb = 0;
  for (let i = 0; i < a.length; i++) {
    ma += a[i];
    mb += b[i];
  }
  ma /= a.length;
  mb /= b.length;
  let ab = 0;
  let aa = 0;
  let bb = 0;
  for (let i = 0; i < a.length; i++) {
    const x = a[i] - ma;
    const y = b[i] - mb;
    ab += x * y;
    aa += x * x;
    bb += y * y;
  }
  return ab / Math.sqrt(aa * bb || 1);
}

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
/* ---------- The files: the two videos and the poster, nothing else ---------- */
{
  note('media (public/media/hero-b/)');
  const files = (await readdir(media)).sort();
  const sizes = await Promise.all(files.map(async (f) => `${f} ${((await stat(join(media, f))).size / 1024).toFixed(0)} KB`));
  note(`  ${sizes.join(', ')}`);
  const extra = files.filter((f) => !MEDIA_FILES.includes(f));
  const missing = MEDIA_FILES.filter((f) => !files.includes(f));
  if (extra.length) bad(`public/media/hero-b/ holds files the hero does not use: ${extra.join(', ')}`);
  if (missing.length) bad(`public/media/hero-b/ is missing ${missing.join(', ')}`);
}

const { server, url } = await serve();
const browser = await chromium.launch({ channel: 'msedge' });

// The glass's chunk, by its content, so version A can be checked for never asking for it.
const astroDir = join(root, 'dist', '_astro');
let glassChunk = null;
for (const f of await readdir(astroDir)) {
  if (f.endsWith('.js') && (await readFile(join(astroDir, f), 'utf8')).includes('Hero glass: shader')) glassChunk = f;
}
note(`glass chunk: ${glassChunk ?? 'not found'}`);
if (!glassChunk) bad('the glass chunk was not found in dist/_astro');

/* ---------- B: load-in, rest, strokes, keystrokes, the button, contrast ---------- */
for (const [size, opts] of Object.entries(SIZES)) {
  note(`\n[${size}] version B`);
  const context = await browser.newContext({ ...opts, reducedMotion: 'no-preference' });
  await context.addInitScript(FORCE_B);
  const page = await context.newPage();
  const done = watch(page, `${size} B`);
  const requests = [];
  page.on('request', (r) => requests.push(r.url()));
  await page.goto(`${url}/?ab=b`, { waitUntil: 'commit' });
  const vw = opts.viewport.width;
  const vh = opts.viewport.height;

  // The load-in: the copy arrives; then, with the pointer untouched, the demonstration draws itself and drains.
  const times = [];
  for (const [ms, name] of [[200, 'load-0.2s'], [800, 'load-0.8s']]) times.push(`${name}@${Math.round(await shootAt(page, ms, `${size}-${name}.png`))}ms`);
  await untilPaint(page, 1100);
  const before = await maskSum(page);
  times.push(`sweep@${Math.round(await shootAt(page, 2300, `${size}-load-sweep.png`))}ms`);
  const during = { sum: await maskSum(page), ...(await hb(page)) };
  await untilPaint(page, 5600);
  const after = await maskSum(page);
  times.push(`rest@${Math.round(await shootAt(page, 5700, `${size}-rest.png`))}ms`);
  note(`  shots at ${times.join(', ')} after first paint`);
  note(`  trail at rest before the demonstration: ${before}; during it: ${during.sum.toFixed(1)} (demonstration ${during.intro}); after it: ${after}`);
  if (before !== 0) bad(`${size}: there is trail before the demonstration (${before})`);
  if (!(during.sum > 0) || during.intro !== 'running') bad(`${size}: the demonstration did not draw (${during.intro}, ${during.sum})`);
  if (after !== 0) bad(`${size}: the demonstration had not drained by 5.6 s (${after})`);
  const state = await page.evaluate(() => ({
    ...window.__hb.state(),
    glass: document.getElementById('hero-b').dataset.glass,
    src: document.querySelector('.hb-video')?.currentSrc ?? null,
    preload: document.querySelector('.hb-video')?.preload ?? null,
  }));
  note(`  glass: ${state.glass}, frames drawn: ${state.frames}, footage: ${state.src?.replace(url, '')} (preload ${state.preload}), ${state.video}`);
  note(`  trail texture: ${state.packed ? '8-bit, packed' : 'half float'}; the glass draws from: ${state.texture}; the word for the tears: ${state.word ? `${state.word} px wide` : 'not drawn'}`);
  if (state.glass !== 'live') bad(`${size}: the glass is not live (${state.glass})`);
  const wantVideo = VIDEO[size];
  if (!state.src?.endsWith(wantVideo)) bad(`${size}: expected ${wantVideo}, got ${state.src}`);
  if (state.texture !== 'video') bad(`${size}: the glass is not drawing the video (${state.texture})`);
  if (!(state.word > 0)) bad(`${size}: the word for the duplicate's tears was not drawn`);
  if (state.video !== 'playing') bad(`${size}: the footage is not playing`);
  if (!requests.some((u) => u.includes(glassChunk))) bad(`${size}: the glass chunk was not loaded under B`);
  await layoutCheck(page, `${size} B`);
  await buttonCheck(page, `${size} B`);
  const lcp = await page.evaluate(
    () =>
      new Promise((ok) => {
        new PerformanceObserver((list) => {
          const e = list.getEntries().at(-1);
          ok({ t: Math.round(e.startTime), el: e.element ? `${e.element.tagName.toLowerCase()}.${e.element.className}` : 'none' });
        }).observe({ type: 'largest-contentful-paint', buffered: true });
        setTimeout(() => ok({ t: -1, el: 'none' }), 1000);
      }),
  );
  note(`  LCP ${lcp.t}ms on ${lcp.el}`);

  const { free, box } = state;
  const top = await page.evaluate(() => document.querySelector('.hb-canvas').getBoundingClientRect().top);
  // The copy's box in the viewport.
  const copy = { x0: box.x0, y0: box.y0 + top, x1: box.x1, y1: box.y1 + top };
  const fx = (a) => free.x0 + (free.x1 - free.x0) * a;
  const fy = (a) => free.y0 + top + (free.y1 - free.y0) * a;
  const copyClear = async (label) => {
    const r = await page.evaluate((b) => window.__hb.maskIn(b.x0, b.y0, b.x1, b.y1), copy);
    // The band of the copy's rows: from the screen's left edge to the copy's right, and to the right edge on a phone.
    const band = { x0: 0, y0: copy.y0, x1: size === 'phone' ? vw : copy.x1, y1: copy.y1 };
    const s = await page.evaluate((b) => window.__hb.maskIn(b.x0, b.y0, b.x1, b.y1), band);
    note(`  ${label}: the most trail inside the copy's box: ${r.max.toFixed(3)}; across the band of its rows from the screen's edge: ${s.max.toFixed(3)} (the glass begins at ${EDGE})`);
    if (r.max >= EDGE) bad(`${size}: ${label}: the trail reaches into the copy's box (${r.max.toFixed(3)})`);
    if (s.max >= EDGE) bad(`${size}: ${label}: the trail is left in the band of the copy's rows (${s.max.toFixed(3)})`);
  };

  if (size === 'desktop') {
    // No more than 60 frames a second: at rest only the footage's own frames (24 a second) are drawn.
    const rest = await rate(page, 2000);
    const stroking = await rate(page, () => mouseStroke(page, (t) => [fx(0.1 + 0.8 * t), fy(0.5 + 0.35 * Math.sin(t * 9))], 110));
    note(`  frames drawn a second: ${rest.toFixed(1)} at rest, ${stroking.toFixed(1)} while a stroke is drawn`);
    if (rest > 30) bad(`${size}: ${rest.toFixed(1)} frames a second at rest (the footage has 24)`);
    if (stroking > CAP) bad(`${size}: ${stroking.toFixed(1)} frames a second while a stroke is drawn (60 at most)`);
    await drain(page);
    // A stroke over the keyboard (shot part-way along), then let it drain.
    await mouseStroke(page, (t) => [fx(0.1 + 0.8 * t), fy(0.75 - 0.5 * t + 0.18 * Math.sin(t * 6))], 24, () => page.screenshot({ path: join(out, `${size}-mid-stroke.png`) }));
    await page.screenshot({ path: join(out, `${size}-stroke.png`) });
    const sum = await maskSum(page);
    const drained = await drain(page);
    note(`  a mouse stroke over the keyboard: trail ${sum.toFixed(1)}; drained to nothing in ${drained} ms after it ended`);
    if (!(sum > 0)) bad(`${size}: a mouse stroke drew no trail`);
    if (drained < 0 || drained > 2200) bad(`${size}: the trail took too long to drain (${drained} ms)`);
    // A stroke from the keyboard across the copy, out to the screen's left edge.
    const cy = (copy.y0 + copy.y1) / 2;
    await mouseStroke(page, (t) => [fx(0.7) - (fx(0.7) - 10) * t, cy - 60 + 120 * t], 30);
    await page.screenshot({ path: join(out, `${size}-stroke-across-copy.png`) });
    await copyClear('a stroke across the copy');
    await page.waitForTimeout(400);
    await copyClear('the same, 0.4 s on');
    await drain(page);
    // A click on empty footage: a keystroke ring. The pointer is put there first and left to drain, so only the
    // ring shows.
    await page.mouse.move(fx(0.5), fy(0.5), { steps: 1 });
    await drain(page);
    await page.mouse.down();
    await page.mouse.up();
    await page.waitForTimeout(320);
    await page.screenshot({ path: join(out, `${size}-keystroke.png`) });
    const rings = (await hb(page)).pulses;
    note(`  a click on the footage: ${rings} keystroke ring(s) spreading`);
    if (rings < 1) bad(`${size}: a click sent no keystroke ring`);
    await page.waitForTimeout(1500);
    // The pointer resting over the keyboard leaves nothing.
    const still = await maskSum(page);
    note(`  the pointer resting over the keyboard: trail ${still}`);
    if (still !== 0) bad(`${size}: a resting pointer leaves trail (${still})`);
    // The mouse moves a long way while the hero is off screen: coming back draws nothing.
    await page.evaluate(() => window.scrollTo({ top: innerHeight * 3, behavior: 'instant' }));
    await page.waitForTimeout(700);
    for (let i = 0; i < 12; i++) {
      await page.mouse.move(100 + ((i * 457) % (vw - 200)), 100 + ((i * 263) % (vh - 200)));
      await page.waitForTimeout(30);
    }
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await page.waitForTimeout(700);
    const streak = await maskSum(page);
    await page.screenshot({ path: join(out, `${size}-back-from-scroll.png`) });
    note(`  the mouse moved while the hero was off screen, then the page came back to it: trail ${streak}`);
    if (streak !== 0) bad(`${size}: coming back to the hero drew a stroke from where the pointer had been (${streak.toFixed(1)})`);
    // Pause motion, by keyboard: the next stop after the hero's buttons; it pauses the footage and plays it again.
    await page.locator('#hero-b .hb-keys :is(a, button)').last().focus();
    await page.keyboard.press('Tab');
    const focus = await page.evaluate(() => {
      const a = document.activeElement;
      const s = getComputedStyle(a);
      return { pause: a.classList.contains('hb-pause'), visible: a.matches(':focus-visible'), outline: `${s.outlineStyle} ${s.outlineWidth}` };
    });
    await page.screenshot({ path: join(out, `${size}-pause-focus.png`) });
    note(`  Tab from the second button: ${focus.pause ? 'the pause button' : 'something else'}, focus visible: ${focus.visible} (outline ${focus.outline})`);
    if (!focus.pause) bad(`${size}: the pause button is not next in the tab order after the hero's buttons`);
    if (!focus.visible || focus.outline.startsWith('none')) bad(`${size}: the pause button's focus is not visible`);
    await page.keyboard.press('Space');
    await page.waitForTimeout(300);
    const t1 = await page.evaluate(() => document.querySelector('.hb-video').currentTime);
    await page.waitForTimeout(1000);
    const paused = await page.evaluate((t) => ({ pressed: document.querySelector('.hb-pause').getAttribute('aria-pressed'), still: document.querySelector('.hb-video').currentTime === t, ...window.__hb.state() }), t1);
    await page.screenshot({ path: join(out, `${size}-paused.png`) });
    const pausedRate = await rate(page, 1000);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(600);
    const resumed = await page.evaluate(() => ({ pressed: document.querySelector('.hb-pause').getAttribute('aria-pressed'), ...window.__hb.state() }));
    note(`  Space: aria-pressed ${paused.pressed}, footage ${paused.video} (its clock ${paused.still ? 'stopped' : 'still running'}), ${pausedRate.toFixed(1)} frames a second; Enter: aria-pressed ${resumed.pressed}, footage ${resumed.video}`);
    if (paused.pressed !== 'true' || paused.video !== 'paused' || !paused.still) bad(`${size}: the pause button did not pause the footage`);
    if (pausedRate > 1) bad(`${size}: the hero keeps drawing while paused at rest (${pausedRate.toFixed(1)} a second)`);
    if (resumed.pressed !== 'false' || resumed.video !== 'playing') bad(`${size}: the pause button did not play the footage again`);
    await page.mouse.move(vw - 2, vh - 2);
  } else {
    const cdp = await context.newCDPSession(page);
    // A touch drag across the free space (right to left: a drag from the left edge can be taken as "back").
    await touchStroke(cdp, page, (t) => [fx(0.95 - 0.9 * t), fy(0.5) + 18 * Math.sin(t * 5)], 16, false, () => page.screenshot({ path: join(out, `${size}-mid-stroke.png`) }));
    await page.screenshot({ path: join(out, `${size}-touch-drag.png`) });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    const sum = await maskSum(page);
    const drained = await drain(page);
    note(`  a touch drag across the footage: trail ${sum.toFixed(1)}; drained to nothing in ${drained} ms`);
    if (!(sum > 0)) bad(`${size}: a touch drag drew no trail`);
    if (drained < 0 || drained > 2200) bad(`${size}: the trail took too long to drain (${drained} ms)`);
    // A drag up the hero still scrolls the page.
    const y0 = Math.round(vh * 0.3);
    await touchStroke(cdp, page, (t) => [vw * 0.4 + 60 * t, y0 - 260 * t], 14);
    await page.waitForTimeout(500);
    const scrolled = await page.evaluate(() => window.scrollY);
    note(`  a touch drag of 260px up the hero scrolled the page ${Math.round(scrolled)}px`);
    if (scrolled < 40) bad(`${size}: a touch drag on the hero did not scroll the page`);
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await page.waitForTimeout(400);
    await drain(page);
    // A tap on empty footage: a keystroke ring.
    await page.touchscreen.tap(fx(0.5), fy(0.4));
    await page.waitForTimeout(300);
    await page.screenshot({ path: join(out, `${size}-keystroke.png`) });
    const rings = (await hb(page)).pulses;
    note(`  a tap on the footage: ${rings} keystroke ring(s) spreading`);
    if (rings < 1) bad(`${size}: a tap sent no keystroke ring`);
    // A stroke across the copy: the copy's box and the band of its rows stay clear.
    await page.waitForTimeout(1300);
    const cy = (copy.y0 + copy.y1) / 2;
    await touchStroke(cdp, page, (t) => [vw - 10 - (vw - 40) * t, cy], 16, false);
    await page.screenshot({ path: join(out, `${size}-stroke-across-copy.png`) });
    await copyClear('a touch stroke across the copy');
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    // With nobody touching the screen, a small stroke draws itself 8 seconds after the last touch.
    const t0 = Date.now();
    await page.waitForFunction(() => window.__hb.state().ghost === 'idle', null, { polling: 50, timeout: 12000 }).catch(() => {});
    const idle = await hb(page);
    note(`  untouched: a stroke drew itself ${((Date.now() - t0) / 1000).toFixed(1)} s after the last touch (${idle.idleStrokes} so far)`);
    if (idle.ghost !== 'idle') bad(`${size}: no stroke drew itself while untouched`);
    else {
      await page.waitForTimeout(1000);
      await page.screenshot({ path: join(out, `${size}-idle-stroke.png`) });
    }
    await drain(page);
  }

  // Off screen, nothing is drawn and the video waits.
  await page.evaluate(() => window.scrollTo({ top: innerHeight * 3, behavior: 'instant' }));
  await page.waitForTimeout(700);
  const off = await page.evaluate(async () => {
    const c = document.querySelector('.hb-canvas');
    const a = c.hbFrames;
    await new Promise((ok) => setTimeout(ok, 700));
    return { drawn: c.hbFrames - a, paused: document.querySelector('.hb-video').paused };
  });
  note(`  off screen: ${off.drawn} frames drawn in 0.7s, video paused: ${off.paused}`);
  if (off.drawn > 0 || !off.paused) bad(`${size}: the hero keeps drawing or playing off screen`);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await page.waitForTimeout(900);

  // Contrast over the footage's loop (about 8 seconds), with a stroke crossing the copy before every sample.
  let cross;
  if (size === 'desktop') {
    cross = (i) => {
      const y = copy.y0 + (copy.y1 - copy.y0) * (0.15 + (i % 5) * 0.18);
      return mouseStroke(page, (t) => [fx(0.4) - (fx(0.4) - 30) * t, y + 40 * Math.sin(t * 4)], 14);
    };
  } else {
    const cdp = await context.newCDPSession(page);
    cross = (i) => {
      const y = copy.y0 + (copy.y1 - copy.y0) * (0.1 + (i % 5) * 0.2);
      return touchStroke(cdp, page, (t) => [vw - 10 - (vw - 40) * t, y], 10);
    };
  }
  await sampleContrast(page, 16, 300, `${size} B, strokes crossing the copy,`, async (i) => {
    await cross(i);
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  });
  done();
  await context.close();
}

/* ---------- The demonstration and a pointer that has not moved ---------- */
for (const [label, extra] of [['a pointermove that has not moved', 0], ['a pointer that really moves', 40]]) {
  note(`\n[desktop] version B, ${label} before the demonstration`);
  const context = await browser.newContext({ ...SIZES.desktop });
  await context.addInitScript(FORCE_B);
  const page = await context.newPage();
  const done = watch(page, `desktop B ${label}`);
  await page.goto(`${url}/?ab=b`, { waitUntil: 'commit' });
  // The glass is listening by about 0.2 s; Edge's own pointermove under a resting cursor comes about then.
  await page.waitForFunction(() => Boolean(window.__hb), null, { polling: 10, timeout: 10000 });
  await page.mouse.move(1100, 500);
  if (extra) {
    await page.waitForTimeout(200);
    await page.mouse.move(1100 + extra, 500 + extra / 2, { steps: 4 });
  }
  await untilPaint(page, 2300);
  const s = await hb(page);
  const sum = await maskSum(page);
  note(`  demonstration: ${s.intro}; trail: ${sum.toFixed(1)}`);
  if (!extra && (s.intro !== 'running' || !(sum > 0))) bad(`desktop: a pointermove that had not moved skipped the demonstration (${s.intro})`);
  if (extra && s.intro !== 'skipped') bad(`desktop: the demonstration ran although the pointer had moved (${s.intro})`);
  await page.screenshot({ path: join(out, extra ? 'desktop-pointer-moved-first.png' : 'desktop-pointer-resting.png') });
  done();
  await context.close();
}

/* ---------- The reveal: the footage's own frame, distorted ---------- */
for (const [size, opts] of Object.entries(SIZES)) {
  note(`\n[${size}] version B, the reveal: the frame on screen, under the glass, distorted`);
  const context = await browser.newContext({ ...opts });
  await context.addInitScript(FORCE_B);
  const page = await context.newPage();
  const done = watch(page, `${size} B reveal`);
  await page.goto(`${url}/?ab=b`, { waitUntil: 'commit' });
  await untilPaint(page, 5600);
  // The footage held on one frame, so the same place can be shot at rest, under the glass and at rest again.
  await page.evaluate(() => document.querySelector('.hb-pause').click());
  await page.waitForTimeout(400);
  const s = await hb(page);
  const top = await page.evaluate(() => document.querySelector('.hb-canvas').getBoundingClientRect().top);
  const desk = size === 'desktop';
  const y = Math.round(s.free.y0 + top + (s.free.y1 - s.free.y0) * (desk ? 0.3 : 0.5));
  const x0 = s.free.x0 + 20;
  const x1 = s.free.x1 - 20;
  // The blocks compared (CSS px): about the size of the corruption's own pieces, smaller than a block it shoves.
  // The clip: a band of them along the stroke, as tall as the glass's flat inside allows.
  const C = desk ? 14 : 12;
  const rows = desk ? 4 : 2;
  const clip = { x: Math.round(x0 + (x1 - x0) * (desk ? 0.25 : 0.1)), y: y - (rows / 2) * C, width: Math.round((x1 - x0) * (desk ? 0.5 : 0.8)), height: rows * C };
  const atRest = await page.screenshot({ clip });
  // Two quick passes along the clip, there and back, 50 px past each end. A finger goes right to left both times.
  const a = clip.x - 50;
  const b = clip.x + clip.width + 50;
  if (desk) {
    await mouseStroke(page, (t) => [a + (b - a) * t, y], 12);
    await mouseStroke(page, (t) => [b - (b - a) * t, y], 12);
  } else {
    const cdp = await context.newCDPSession(page);
    await touchStroke(cdp, page, (t) => [b - (b - a) * t, y], 10);
    await touchStroke(cdp, page, (t) => [b - (b - a) * t, y], 10);
  }
  // Long enough for the fresh trail's tearing with the pointer's speed to have passed.
  await page.waitForTimeout(180);
  // The glass's flat inside: the rim's wipe is over within its bevel (14 px on a desktop, 10 on a phone), so the
  // glass must reach that far past the clip on every side.
  const M = desk ? 14 : 10;
  const deep = await page.evaluate(({ c, m }) => window.__hb.maskIn(c.x - m, c.y - m, c.x + c.width + m, c.y + c.height + m), { c: clip, m: M });
  const inside = await page.screenshot({ clip });
  await page.screenshot({ path: join(out, `${size}-reveal.png`) });
  // A close crop of the glass's upper edge over the keyboard, enlarged.
  const edge = await page.screenshot({ clip: desk ? { x: clip.x, y: y - 100, width: 260, height: 120 } : { x: clip.x, y: y - 50, width: 150, height: 60 } });
  const em = await sharp(edge).metadata();
  await sharp(edge).resize(em.width * (desk ? 3 : 2), em.height * (desk ? 3 : 2), { kernel: 'nearest' }).toFile(join(out, `${size}-reveal-edge.png`));
  await drain(page);
  await page.waitForTimeout(200);
  const again = await page.screenshot({ clip });
  // Another frame: half a loop away.
  const seek = await page.evaluate(async () => {
    const v = document.querySelector('.hb-video');
    const from = v.currentTime;
    const to = (from + v.duration / 2) % v.duration;
    await new Promise((ok) => {
      v.addEventListener('seeked', ok, { once: true });
      v.currentTime = to;
    });
    return { from, to, duration: v.duration };
  });
  await page.waitForTimeout(500);
  const other = await page.screenshot({ clip });
  const [R, I, A, O] = await Promise.all([atRest, inside, again, other].map(grey));
  const c = Math.round(C * (R.w / clip.width));
  const blockSame = corr(blocks(I, c), blocks(R, c));
  const blockOther = corr(blocks(I, c), blocks(O, c));
  const framesAlike = corr(blocks(R, c), blocks(O, c));
  const pixSame = corr(I.L, R.L);
  const pixRest = corr(A.L, R.L);
  const pixOther = corr(O.L, R.L);
  note(`  ${clip.width}x${clip.height} px at ${clip.x},${clip.y}; the glass ${deep.min > EDGE ? 'covers' : 'does not cover'} it with ${M} px to spare (trail at least ${deep.min.toFixed(2)} there); frame at ${seek.from.toFixed(2)} s, the other at ${seek.to.toFixed(2)} s of ${seek.duration.toFixed(2)}`);
  note(`  block by block (${C} px): under the glass against this frame ${blockSame.toFixed(3)}, against the other frame ${blockOther.toFixed(3)}; the two frames against each other ${framesAlike.toFixed(3)}`);
  note(`  pixel by pixel: under the glass against this frame ${pixSame.toFixed(3)}; at rest against itself, after the stroke had drained ${pixRest.toFixed(3)}; the other frame against this one ${pixOther.toFixed(3)}`);
  if (!(deep.min > EDGE)) bad(`${size}: the clip is not inside the glass's flat inside (${deep.min.toFixed(2)})`);
  if (!(pixRest >= 0.98)) bad(`${size}: the footage did not hold still for the comparison (${pixRest.toFixed(3)})`);
  if (!(blockSame >= 0.8)) bad(`${size}: under the glass, the picture does not follow the frame at that place (${blockSame.toFixed(3)})`);
  if (!(blockSame - blockOther >= 0.1) || !(blockSame > framesAlike)) bad(`${size}: under the glass, the picture is not clearly this frame rather than another (${blockSame.toFixed(3)} against ${blockOther.toFixed(3)}; frames alike ${framesAlike.toFixed(3)})`);
  if (!(pixSame <= 0.95)) bad(`${size}: under the glass, the picture is barely distorted (${pixSame.toFixed(3)} pixel by pixel)`);
  done();
  await context.close();
}

/* ---------- A phone: the button pauses the strokes that draw themselves, and there are three at most ---------- */
{
  note('\n[phone] version B, strokes that draw themselves, paused and counted (the wait shortened to 0.6 s)');
  const context = await browser.newContext({ ...SIZES.phone });
  await context.addInitScript(FORCE_B);
  await context.addInitScript(() => { window.__hbIdle = 600; });
  const page = await context.newPage();
  const done = watch(page, 'phone B idle strokes');
  await page.goto(`${url}/?ab=b`, { waitUntil: 'commit' });
  await page.waitForFunction(() => window.__hb?.state().ghost === 'idle', null, { polling: 30, timeout: 15000 }).catch(() => {});
  const first = await hb(page);
  if (first.ghost !== 'idle') bad('phone: no stroke drew itself (shortened wait)');
  await page.locator('.hb-pause').tap();
  await page.waitForTimeout(200);
  const t1 = await page.evaluate(() => document.querySelector('.hb-video').currentTime);
  const p0 = await hb(page);
  await page.screenshot({ path: join(out, 'phone-paused.png') });
  await page.waitForTimeout(3500);
  const p1 = await page.evaluate((t) => ({ still: document.querySelector('.hb-video').currentTime === t, pressed: document.querySelector('.hb-pause').getAttribute('aria-pressed'), ...window.__hb.state() }), t1);
  note(`  tapped "Pause motion" during stroke ${first.idleStrokes}: aria-pressed ${p1.pressed}, the stroke ${p0.ghost ?? 'stopped'}, footage ${p1.video} (clock ${p1.still ? 'stopped' : 'running'}); 3.5 s on: ${p1.idleStrokes} stroke(s)`);
  if (p1.pressed !== 'true' || p0.ghost !== null || p1.video !== 'paused' || !p1.still) bad('phone: the pause button did not stop the footage and the stroke');
  if (p1.idleStrokes !== first.idleStrokes) bad(`phone: strokes drew themselves while paused (${first.idleStrokes} then ${p1.idleStrokes})`);
  await page.locator('.hb-pause').tap();
  await page.waitForFunction(() => window.__hb.state().idleStrokes >= 3, null, { polling: 50, timeout: 15000 }).catch(() => {});
  const p2 = await hb(page);
  await page.waitForTimeout(5000);
  const p3 = await hb(page);
  note(`  tapped again: footage ${p2.video}, strokes went on to ${p2.idleStrokes}; 5 s later, ${p3.idleStrokes} in all`);
  if (p2.video !== 'playing') bad('phone: the footage did not play again');
  if (p3.idleStrokes !== 3) bad(`phone: ${p3.idleStrokes} strokes drew themselves in a page view (3 at most)`);
  await buttonCheck(page, 'phone B');
  done();
  await context.close();
}

/* ---------- Data Saver, and a refused autoplay ---------- */
for (const [size, opts] of Object.entries(SIZES)) {
  note(`\n[${size}] version B, Data Saver on`);
  const context = await browser.newContext({ ...opts });
  await context.addInitScript(FORCE_B);
  await context.addInitScript(SAVE_DATA);
  const page = await context.newPage();
  const done = watch(page, `${size} B Data Saver`);
  const requests = [];
  page.on('request', (r) => requests.push(r.url()));
  await page.goto(`${url}/?ab=b`, { waitUntil: 'networkidle' });
  await untilPaint(page, 5600);
  const s = await hb(page);
  if (size === 'desktop') await mouseStroke(page, (t) => [900 + 400 * t, 300 + 250 * t]);
  else {
    const cdp = await context.newCDPSession(page);
    await touchStroke(cdp, page, (t) => [360 - 320 * t, 220 + 20 * Math.sin(t * 4)], 16, false);
  }
  const sum = await maskSum(page);
  await page.screenshot({ path: join(out, `${size}-save-data.png`) });
  const s2 = await hb(page);
  const mp4 = requests.filter((u) => u.endsWith('.mp4'));
  const ours = requests.filter((u) => u.includes('/media/hero-b/')).map((u) => u.replace(/^.*\/media\/hero-b\//, ''));
  note(`  glass: ${s.mode}, footage: ${s.video}, video requests: ${mp4.length}, a stroke: trail ${sum.toFixed(1)}; the glass draws from: ${s2.texture}; fetched from /media/hero-b/: ${ours.join(', ')}`);
  if (mp4.length || s.video !== 'none') bad(`${size} Data Saver: the video was fetched (${mp4.join(', ')})`);
  if (s.mode !== 'live' || !(sum > 0)) bad(`${size} Data Saver: the glass is not live over the poster`);
  if (s2.texture !== 'poster') bad(`${size} Data Saver: the glass is not drawing the poster (${s2.texture})`);
  done();
  await context.close();
}
for (const [size, opts] of Object.entries(SIZES)) {
  note(`\n[${size}] version B, autoplay refused`);
  const context = await browser.newContext({ ...opts });
  await context.addInitScript(FORCE_B);
  await context.addInitScript(REFUSE_PLAY);
  const page = await context.newPage();
  const done = watch(page, `${size} B autoplay refused`);
  await page.goto(`${url}/?ab=b`, { waitUntil: 'networkidle' });
  await untilPaint(page, 3000);
  const before = await page.evaluate(() => ({ marked: document.querySelector('.hb-video').classList.contains('is-playing'), ...window.__hb.state() }));
  const free = before.free;
  const top = await page.evaluate(() => document.querySelector('.hb-canvas').getBoundingClientRect().top);
  const x = (free.x0 + free.x1) / 2;
  const y = free.y0 + top + (free.y1 - free.y0) * 0.4;
  if (size === 'desktop') await page.mouse.click(x, y);
  else await page.touchscreen.tap(x, y);
  await page.waitForTimeout(1200);
  const after = await page.evaluate(() => ({ marked: document.querySelector('.hb-video').classList.contains('is-playing'), ...window.__hb.state() }));
  note(`  refused: footage ${before.video}, shown as playing: ${before.marked}, waiting for a ${size === 'desktop' ? 'click' : 'tap'}: ${before.retry}, demonstration ${before.intro} over the ${before.texture}; after one: footage ${after.video}, shown as playing: ${after.marked}, the glass draws from the ${after.texture}`);
  if (before.video !== 'paused' || before.marked || !before.retry) bad(`${size}: a refused autoplay was not handled (${before.video}, marked ${before.marked}, retry ${before.retry})`);
  if (before.texture !== 'poster' || before.intro === 'pending') bad(`${size}: with the footage refused, the demonstration did not run over the poster (${before.intro}, ${before.texture})`);
  if (after.video !== 'playing' || !after.marked) bad(`${size}: the footage did not play at the ${size === 'desktop' ? 'click' : 'tap'}`);
  if (after.texture !== 'video') bad(`${size}: once playing, the glass does not draw the video (${after.texture})`);
  done();
  await context.close();
}

/* ---------- Reduced motion ---------- */
for (const [size, opts] of Object.entries(SIZES)) {
  note(`\n[${size}] version B, reduced motion`);
  const context = await browser.newContext({ ...opts, reducedMotion: 'reduce' });
  await context.addInitScript(FORCE_B);
  const page = await context.newPage();
  const done = watch(page, `${size} B reduced`);
  const requests = [];
  page.on('request', (r) => requests.push(r.url()));
  await page.goto(`${url}/?ab=b`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(2600);
  if (size === 'desktop') await mouseStroke(page, (t) => [900 + 400 * t, 300 + 200 * t]);
  await page.screenshot({ path: join(out, `${size}-reduced.png`) });
  const r = await page.evaluate(async () => {
    const c = document.querySelector('.hb-canvas');
    const a = c.hbFrames ?? 0;
    await new Promise((ok) => setTimeout(ok, 1000));
    return {
      glass: document.getElementById('hero-b').dataset.glass,
      first: a,
      more: (c.hbFrames ?? 0) - a,
      video: Boolean(document.querySelector('.hb-video')),
      button: !document.querySelector('.hb-pause').hidden,
      running: document.getAnimations().filter((x) => x.playState === 'running' && x.effect?.target?.closest?.('#hero-b')).length,
      sum: window.__hb.maskSum(),
      intro: window.__hb.state().intro,
    };
  });
  note(`  glass: ${r.glass}, frames: ${r.first} then ${r.more} more in 1s, video element: ${r.video}, pause button shown: ${r.button}, animations running in the hero: ${r.running}, demonstration: ${r.intro}, trail: ${r.sum}`);
  if (r.glass !== 'still' || r.first < 1) bad(`${size} reduced: the still frame was not drawn`);
  if (r.more > 0) bad(`${size} reduced: the canvas keeps drawing`);
  if (r.video || requests.some((u) => u.endsWith('.mp4'))) bad(`${size} reduced: the video was loaded`);
  if (r.button) bad(`${size} reduced: the pause button is shown with nothing to pause`);
  if (r.running > 0) bad(`${size} reduced: something in the hero is animating`);
  if (r.sum !== 0 || r.intro !== 'skipped') bad(`${size} reduced: a trail or the demonstration ran`);
  await sampleContrast(page, 2, 200, `${size} B reduced`, null);
  done();
  await context.close();
}

/* ---------- No WebGL, and a lost context ---------- */
for (const [size, opts] of Object.entries(SIZES)) {
  note(`\n[${size}] version B, no WebGL`);
  const context = await browser.newContext({ ...opts });
  await context.addInitScript(FORCE_B);
  await context.addInitScript(NO_WEBGL);
  const page = await context.newPage();
  const done = watch(page, `${size} B no WebGL`);
  await page.goto(`${url}/?ab=b`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(2500);
  await page.screenshot({ path: join(out, `${size}-no-webgl.png`) });
  const r = await page.evaluate(() => ({
    glass: document.getElementById('hero-b').dataset.glass,
    playing: Boolean(document.querySelector('.hb-video.is-playing')),
    shade: getComputedStyle(document.querySelector('.hb-copy'), '::before').filter,
    src: document.querySelector('.hb-video').currentSrc,
  }));
  note(`  glass: ${r.glass}, video showing: ${r.playing} (${r.src.replace(url, '')}), shade behind the copy: ${r.shade}`);
  if (r.glass !== 'flat' || !r.shade || r.shade === 'none') bad(`${size} no WebGL: the fallback did not take over`);
  if (!r.src.endsWith(VIDEO[size])) bad(`${size} no WebGL: expected ${VIDEO[size]}, got ${r.src}`);
  await buttonCheck(page, `${size} B no WebGL`);
  await page.evaluate(() => document.querySelector('.hb-pause').click());
  await page.waitForTimeout(300);
  const paused = await page.evaluate(() => document.querySelector('.hb-video').paused);
  await page.evaluate(() => document.querySelector('.hb-pause').click());
  await page.waitForTimeout(500);
  const again = await page.evaluate(() => !document.querySelector('.hb-video').paused);
  note(`  the pause button: footage paused ${paused}, then playing again ${again}`);
  if (!paused || !again) bad(`${size} no WebGL: the pause button does not work on the footage`);
  await sampleContrast(page, 6, 600, `${size} B no WebGL`, null);
  done();
  await context.close();
}
{
  note('\n[desktop] version B, WebGL context lost and restored');
  const context = await browser.newContext({ ...SIZES.desktop });
  await context.addInitScript(FORCE_B);
  const page = await context.newPage();
  const done = watch(page, 'desktop B context loss');
  await page.goto(`${url}/?ab=b`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(2000);
  // The footage held on one frame and shot through the canvas, then the context lost: the video as it is shows the
  // same frame in the same place.
  await page.evaluate(() => document.querySelector('.hb-pause').click());
  await page.waitForTimeout(400);
  const st = await hb(page);
  const ctop = await page.evaluate(() => document.querySelector('.hb-canvas').getBoundingClientRect().top);
  const flatClip = { x: Math.round(st.free.x0 + 20), y: Math.round(st.free.y0 + ctop + 40), width: Math.round((st.free.x1 - st.free.x0) * 0.6), height: Math.round((st.free.y1 - st.free.y0) * 0.5) };
  const live = await grey(await page.screenshot({ clip: flatClip }));
  const during = await page.evaluate(async () => {
    window.__lose = document.querySelector('.hb-canvas').getContext('webgl2').getExtension('WEBGL_lose_context');
    window.__lose.loseContext();
    await new Promise((ok) => setTimeout(ok, 400));
    return document.getElementById('hero-b').dataset.glass;
  });
  const shown = await page.evaluate(() => getComputedStyle(document.querySelector('.hb-video')).opacity);
  const flat = await grey(await page.screenshot({ clip: flatClip }));
  await page.screenshot({ path: join(out, 'desktop-context-lost.png') });
  const flatMatch = corr(flat.L, live.L);
  note(`  while lost, the video as it is (opacity ${shown}) against the same place drawn by the canvas before: ${flatMatch.toFixed(3)}`);
  if (shown !== '1' || !(flatMatch > 0.9)) bad(`context loss: the video as it is does not show the same frame in the same place (opacity ${shown}, ${flatMatch.toFixed(3)})`);
  const lost = await page.evaluate(async (d) => {
    window.__lose.restoreContext();
    await new Promise((ok) => setTimeout(ok, 800));
    document.querySelector('.hb-pause').click();
    return { during: d, after: document.getElementById('hero-b').dataset.glass };
  }, during);
  // The trail works again after the restore.
  await mouseStroke(page, (t) => [900 + 400 * t, 300 + 250 * t]);
  const sum = await maskSum(page);
  note(`  while lost: ${lost.during}; restored: ${lost.after}; a stroke after the restore: trail ${sum.toFixed(1)}`);
  if (lost.during !== 'flat' || lost.after !== 'live' || !(sum > 0)) bad('context loss: the hero did not fall back and come back');
  await page.screenshot({ path: join(out, 'desktop-context-restored.png') });
  done();
  await context.close();
}

/* ---------- A: nothing of B is fetched ---------- */
for (const [size, opts] of Object.entries(SIZES)) {
  note(`\n[${size}] version A`);
  const context = await browser.newContext({ ...opts });
  const page = await context.newPage();
  const done = watch(page, `${size} A`);
  const requests = [];
  page.on('request', (r) => requests.push(r.url()));
  await page.goto(`${url}/`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  await page.mouse.move(400, 400);
  await page.waitForTimeout(500);
  await page.screenshot({ path: join(out, `${size}-version-a.png`) });
  const leaks = requests.filter((u) => u.includes('/media/hero-b/') || (glassChunk && u.includes(glassChunk)));
  const shown = await page.evaluate(() => ({
    ab: document.documentElement.dataset.ab ?? null,
    a: getComputedStyle(document.getElementById('hero')).display,
    b: getComputedStyle(document.getElementById('hero-b')).display,
  }));
  note(`  data-ab: ${shown.ab}, #hero display: ${shown.a}, #hero-b display: ${shown.b}; ${requests.length} requests, ${leaks.length} of them for version B`);
  if (leaks.length) bad(`${size} A: requested ${leaks.join(', ')}`);
  if (shown.a === 'none' || shown.b !== 'none') bad(`${size} A: the wrong hero is shown`);
  done();
  await context.close();
}
await browser.close();

/* ---------- Frame rate, in a visible window with the GPU ---------- */
if (!args.includes('--no-fps')) {
  note('\n[desktop] frame rate, Edge with the GPU (a window opens for about 15 seconds)');
  const headed = await chromium.launch({ channel: 'msedge', headless: false, args: ['--window-size=1460,1000', '--ignore-gpu-blocklist'] });
  const context = await headed.newContext({ ...SIZES.desktop });
  await context.addInitScript(FORCE_B);
  const page = await context.newPage();
  const done = watch(page, 'desktop B headed');
  await page.goto(`${url}/?ab=b`, { waitUntil: 'networkidle' });
  await untilPaint(page, 5600);
  const gpu = await page.evaluate(() => {
    const g = document.createElement('canvas').getContext('webgl2');
    const ext = g?.getExtension('WEBGL_debug_renderer_info');
    return ext ? g.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unknown';
  });
  // The display's own rate, from the browser's frame clock.
  const display = await page.evaluate(
    () =>
      new Promise((ok) => {
        let n = 0;
        const t0 = performance.now();
        const f = () => (++n < 120 ? requestAnimationFrame(f) : ok((n / (performance.now() - t0)) * 1000));
        requestAnimationFrame(f);
      }),
  );
  const rest = await rate(page, 3000);
  await page.mouse.move(1000, 450);
  // Loops over the keyboard for 5 seconds: the trail and the corrupted duplicate under it are drawn the whole time.
  let peak = 0;
  const fps = await rate(page, async () => {
    const t0 = Date.now();
    let i = 0;
    while (Date.now() - t0 < 5000) {
      const a = i++ / 60;
      await page.mouse.move(1060 + 280 * Math.cos(a * 6.28), 470 + 230 * Math.sin(a * 6.28 * 2));
      await page.waitForTimeout(16);
      if (i % 40 === 0) peak = Math.max(peak, await maskSum(page));
    }
  });
  const dpr = await page.evaluate(() => document.querySelector('.hb-canvas').width / innerWidth);
  note(`  renderer: ${gpu}; the display runs at ${display.toFixed(0)} frames a second`);
  note(`  at rest: ${rest.toFixed(1)} frames drawn a second (the footage's own); drawing a trail: ${fps.toFixed(1)} a second (canvas at ${dpr.toFixed(2)}x; trail up to ${peak.toFixed(0)})`);
  if (fps < 50) bad(`frame rate ${fps.toFixed(1)} fps on the GPU`);
  if (fps > CAP) bad(`frame rate ${fps.toFixed(1)} fps: more than 60 a second`);
  if (rest > 30) bad(`${rest.toFixed(1)} frames a second at rest`);
  if (!(peak > 0)) bad('the frame-rate run drew no trail');
  await page.screenshot({ path: join(out, 'desktop-headed.png') });
  done();
  await headed.close();
}

server.close();
note(`\nScreenshots in ${out}`);
if (problems.length) {
  console.log(`\n${problems.length} problem(s)`);
  process.exit(1);
}
console.log('\nAll checks passed.');
