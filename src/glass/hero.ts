// Version B of the homepage hero (docs/ab-homepage.md): the keyboard footage,
// clean, and a liquid glass trail wherever the pointer goes that reveals a
// duplicate of the same footage behind it, corrupted: the same frame, the
// same keys in the same places, glitched. Loaded as its own chunk by
// src/glass/boot.ts, after first paint, and only when the page is showing
// version B.
//
// There is one video. The duplicate is its current frame read a second time
// by the shader, at the same place, and distorted on the way, so it can never
// drift from the footage around it.
//
// One WebGL2 canvas behind the copy (src/glass/shaders.ts):
//   - at rest, the footage as it is, lightly graded into the site's greys,
//     with a soft shade behind the copy and under the header;
//   - the pointer paints a trail into a small texture, which flows a little
//     and drains away about a second after the pointer has passed. The trail
//     is the glass: inside it, the duplicate, pushed about in blocks, torn in
//     slices, split into ghosts, stepped and scanned; at its edge a lens that
//     bends the picture, a bright rim and a highlight, so a stroke wipes the
//     duplicate into view. Where it is fresh, slices tear with the pointer's
//     speed, and a block cursor blinks under the pointer;
//   - a click or a tap on empty space sends a keystroke: a ring of the same
//     glass spreading from the point;
//   - once the copy has arrived, a ghost pointer draws one short stroke over
//     the keyboard, away from the copy, so a visitor can see what is there. It
//     does not run if the visitor has already moved the pointer.
// The copy is never crossed: across the band of its rows and under the header
// the trail is drained as it is laid. Its clock starts at the first paint, as
// the copy's CSS animations do, so the demonstration follows the copy however
// late this chunk arrives.
//
// Phones and tablets: the smaller video, a coarser trail and a lower pixel
// ratio; a touch drag paints (the listeners are passive, so the page always
// scrolls), and while nobody touches it, a small slow stroke draws itself
// after eight seconds, up to three times a page view. With reduced motion
// there is no video and no trail: the poster, drawn once. Without WebGL2, or
// when the context is lost, the poster (and the footage, if motion is
// allowed) is shown as it is, with a CSS shade behind the copy (home-b.css,
// .hb-flat). With Data Saver on, or a 3G connection or slower, there is no
// video: the poster, with the glass live over it, revealing the poster's own
// corrupted duplicate.
//
// The hero's "Pause motion" button stops the footage, the demonstration and the
// strokes that draw themselves, for this page view. It draws only while the
// hero is on screen and the tab is visible, no more than 60 frames a second,
// and at rest only when the footage has a new frame; the video is paused
// otherwise.
import { VERT, SIM, GLASS } from './shaders';

const MEDIA = '/media/hero-b/';
/** The relative luminance the shade presses the footage under the copy and the header down to. #e6eaee on 0.10 is 5.8:1. */
const CAP = 0.1;
/** The trail's step (ms). It runs at this rate whatever the display's, so it drains at the same speed everywhere. */
const STEP = 1000 / 60;
/** When the demonstration stroke starts, in seconds after the first paint: once the copy has arrived. */
const INTRO_AT = 1.55;
/** How long after the last stroke or keystroke the trail can still hold anything (ms). */
const SETTLE = 3000;

/** The word a few of the duplicate's wide tears carry, repeated (the space keeps the repeats apart). */
const WORD = 'KEYSTROKE ';
/** The word's texture: its height (px). The type is drawn at 26 px on a baseline at 24. */
const WORD_H = 32;
/** How tall a wide tear is on the screen (px); the shader's WIDE. */
const WIDE = 16;

type GL = WebGL2RenderingContext;
type Prog = { p: WebGLProgram; u: Record<string, WebGLUniformLocation | null> };
type Target = { tex: WebGLTexture; fbo: WebGLFramebuffer };
/** A stroke drawn by itself: a curve from P0 through P1's pull to P2. */
type Stroke = { kind: 'intro' | 'idle'; x0: number; y0: number; x1: number; y1: number; x2: number; y2: number; at: number; dur: number; r: number; sx: number; sy: number };

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const easeInOut = (t: number) => {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
};
const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** A repeatable number in [0, 1) for a seed. */
const rand = (n: number) => {
  const s = Math.sin(n * 91.345 + 47.853) * 43758.5453;
  return s - Math.floor(s);
};

function hex(name: string): [number, number, number] {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(v);
  return m ? [parseInt(m[1], 16) / 255, parseInt(m[2], 16) / 255, parseInt(m[3], 16) / 255] : [0.5, 0.5, 0.5];
}

export function startGlass(section: HTMLElement): void {
  const canvas = section.querySelector<HTMLCanvasElement>('.hb-canvas');
  const copy = section.querySelector<HTMLElement>('.hb-copy');
  if (!canvas || !copy) return;
  const parts = Array.from(copy.children) as HTMLElement[];
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const light = window.matchMedia('(pointer: coarse), (max-width: 1024px)').matches;
  const phone = window.matchMedia('(max-width: 719px)').matches;
  const coarse = window.matchMedia('(pointer: coarse)').matches;
  /** In a browser driven by a program (the project's own tests) the hero reports on itself; nowhere else. */
  const debug = navigator.webdriver === true;
  /**
   * On a touch screen, how long nobody has touched it before a small stroke draws itself (ms), and how many may in
   * a page view. The tests can shorten the wait (window.__hbIdle), only in a browser driven by a program.
   */
  const hook = debug ? Number((window as unknown as { __hbIdle?: number }).__hbIdle) : 0;
  const IDLE = hook > 0 ? hook : 8000;
  const IDLE_MAX = 3;

  // The demonstration's clock starts at the first paint, as the copy's CSS animations do.
  const paint = performance.getEntriesByName('first-contentful-paint')[0] ?? performance.getEntriesByName('first-paint')[0];
  const t0 = paint ? paint.startTime : performance.now();

  /* ---------- Media ---------- */
  // On a connection the visitor has asked to spare, or a slow one, there is no footage: the poster, with the glass
  // live over it.
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  const lean = Boolean(conn && (conn.saveData || /^(slow-2g|2g|3g)$/.test(conn.effectiveType ?? '')));
  let video: HTMLVideoElement | null = null;
  let videoReady = false;
  let fresh = false;
  /** The footage can say when it has a new frame (requestVideoFrameCallback); without that, its clock is watched. */
  let rvfc = false;
  let lastTime = -1;
  /** The visitor has paused the motion with the hero's button. Kept for this page view only, nowhere else. */
  let held = false;
  const poster = new Image();
  let posterReady = false;
  poster.decoding = 'async';
  poster.onload = () => {
    posterReady = true;
    fresh = true;
    kick();
  };
  poster.onerror = () => {
    if (!poster.src.endsWith('.jpg')) poster.src = `${MEDIA}keys-poster.jpg`;
  };
  poster.src = `${MEDIA}keys-poster.webp`;

  if (!reduced && !lean) {
    video = document.createElement('video');
    video.className = 'hb-video';
    video.muted = true;
    video.defaultMuted = true;
    video.loop = true;
    video.playsInline = true;
    // Nothing is fetched until the footage is asked to play, which is only while the hero is on screen.
    video.preload = 'none';
    video.disablePictureInPicture = true;
    video.setAttribute('muted', '');
    video.setAttribute('playsinline', '');
    video.tabIndex = -1;
    video.setAttribute('aria-hidden', 'true');
    video.src = `${MEDIA}keys-${light ? 720 : 1080}.mp4`;
    canvas.before(video);
    const v: HTMLVideoElement = video;
    rvfc = typeof v.requestVideoFrameCallback === 'function';
    // A new frame of the footage: the only thing drawn at rest.
    const onFrame = () => {
      videoReady = true;
      fresh = true;
      if (!v.paused) v.classList.add('is-playing');
      v.requestVideoFrameCallback(onFrame);
      kick();
    };
    if (rvfc) v.requestVideoFrameCallback(onFrame);
    v.addEventListener('playing', () => {
      videoReady = true;
      fresh = true;
      v.classList.add('is-playing');
      kick();
    });
  }

  // A browser can refuse to play even muted footage (iOS in Low Power Mode does). Then it is not asked again until
  // the visitor's next touch or click, which counts as asking for it.
  const RETRY = ['pointerdown', 'touchstart', 'touchend', 'click'];
  let armed = false;
  let refused = false;
  const wanted = () => visible && !document.hidden && !held;
  function onRetry(): void {
    if (!wanted()) return;
    disarm();
    refused = false;
    play();
  }
  function arm(): void {
    if (armed) return;
    armed = true;
    for (const t of RETRY) window.addEventListener(t, onRetry, { passive: true, capture: true });
  }
  function disarm(): void {
    if (!armed) return;
    armed = false;
    for (const t of RETRY) window.removeEventListener(t, onRetry, { capture: true });
  }
  function play(): void {
    if (!video || !video.paused || held || refused) return;
    video.play().then(disarm, (err: unknown) => {
      // A play() cut short by a pause() (the hero left the screen) is not a refusal.
      if ((err as { name?: string } | null)?.name !== 'NotAllowedError') return;
      refused = true;
      arm();
    });
  }
  function pause(): void {
    if (video && !video.paused) video.pause();
  }

  /* ---------- Layout ---------- */
  let W = 1;
  let H = 1;
  let barH = 0;
  let dpr = 1;
  let dprCap = light ? 1.25 : 1.5;
  let docTop = 0;
  const box = { x0: 0, y0: 0, x1: 0, y1: 0 };
  /**
   * Where no glass may be: the band the copy's rows run across, from the screen's left edge to the copy's right
   * (on a narrow screen, to the right edge too), so no stub of a stroke is left in the margin beside the copy.
   */
  const keep = { x0: 0, y0: 0, x1: 0, y1: 0 };
  /** Where a stroke can be drawn by itself: away from the copy. */
  const free = { x0: 0, y0: 0, x1: 0, y1: 0 };
  let wide = false;
  let brushR = 60;
  /** How far a keystroke's ring spreads (px). */
  let ringR = 460;

  function measure(): void {
    W = canvas!.clientWidth || 1;
    H = canvas!.clientHeight || 1;
    barH = -canvas!.offsetTop;
    docTop = canvas!.getBoundingClientRect().top + window.scrollY;
    dpr = Math.min(window.devicePixelRatio || 1, dprCap);
    const cw = Math.max(1, Math.round(W * dpr));
    const ch = Math.max(1, Math.round(H * dpr));
    if (canvas!.width !== cw || canvas!.height !== ch) {
      canvas!.width = cw;
      canvas!.height = ch;
    }
    // From layout, not from painted boxes, so the copy's own arrival (a transform) moves nothing here.
    const ox = copy!.offsetLeft;
    const oy = copy!.offsetTop + barH;
    box.x0 = Infinity;
    box.y0 = Infinity;
    box.x1 = -Infinity;
    box.y1 = -Infinity;
    for (const el of parts) {
      if (!el.offsetWidth) continue;
      box.x0 = Math.min(box.x0, ox + el.offsetLeft);
      box.y0 = Math.min(box.y0, oy + el.offsetTop);
      box.x1 = Math.max(box.x1, ox + el.offsetLeft + el.offsetWidth);
      box.y1 = Math.max(box.y1, oy + el.offsetTop + el.offsetHeight);
    }
    box.x0 -= 6;
    box.y0 -= 6;
    box.x1 += 6;
    box.y1 += 6;
    wide = box.x1 < W * 0.66;
    Object.assign(keep, { x0: -200, y0: box.y0, x1: wide ? box.x1 : W + 200, y1: box.y1 });
    const scale = wide ? Math.min(1.25, Math.max(0.75, Math.min(W / 1440, H / 900))) : Math.min(1.2, Math.max(0.75, W / 480));
    brushR = (phone ? 50 : light ? 62 : 80) * scale;
    ringR = 460 * Math.min(1, Math.max(0.45, Math.min(W, H * 1.4) / 1200));
    if (wide) Object.assign(free, { x0: box.x1 + 80, y0: barH + 60, x1: W - 50, y1: H - 50 });
    else Object.assign(free, { x0: 28, y0: barH + 40, x1: W - 28, y1: box.y0 - 50 });
    sizeMask();
  }

  /* ---------- GL ---------- */
  let gl: GL | null = null;
  let progs: { sim: Prog; glass: Prog } | null = null;
  let tex: WebGLTexture | null = null;
  /** KEYSTROKE, white on black, for the duplicate's wide tears (null until the data font is in). */
  let wordTex: WebGLTexture | null = null;
  let word: HTMLCanvasElement | null = null;
  let texW = 0;
  let texH = 0;
  let masks: Target[] = [];
  let cur = 0;
  let mw = 0;
  let mh = 0;
  /** The trail's texture holds half floats where the device can draw to them, else 8 bits with the velocity packed. */
  let packed = false;
  let lost = false;

  function compile(g: GL, fs: string, names: string[]): Prog | null {
    const make = (type: number, src: string) => {
      const s = g.createShader(type)!;
      g.shaderSource(s, src);
      g.compileShader(s);
      if (!g.getShaderParameter(s, g.COMPILE_STATUS) && !g.isContextLost()) {
        console.warn('Hero glass: shader did not compile.', g.getShaderInfoLog(s));
        return null;
      }
      return s;
    };
    const v = make(g.VERTEX_SHADER, VERT);
    const f = make(g.FRAGMENT_SHADER, fs);
    if (!v || !f) return null;
    const p = g.createProgram()!;
    g.attachShader(p, v);
    g.attachShader(p, f);
    g.bindAttribLocation(p, 0, 'aPos');
    g.linkProgram(p);
    if (!g.getProgramParameter(p, g.LINK_STATUS)) return null;
    return { p, u: Object.fromEntries(names.map((n) => [n, g.getUniformLocation(p, n)])) };
  }

  function param(g: GL): void {
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.LINEAR);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
  }

  function initGL(): boolean {
    const g = gl;
    if (!g) return false;
    packed = !(g.getExtension('EXT_color_buffer_float') || g.getExtension('EXT_color_buffer_half_float'));
    const sim = compile(g, SIM(packed), ['uRes', 'uPrev', 'uDt', 'uSeg', 'uSegP', 'uBox', 'uBar']);
    const glass = compile(g, GLASS, ['uRes', 'uVideo', 'uMask', 'uWord', 'uCover', 'uGlitch', 'uCell', 'uDpr', 'uTime', 'uPtr', 'uVel', 'uLight', 'uCopy', 'uKeep', 'uShade', 'uG0', 'uG1', 'uG2', 'uInk', 'uLook', 'uPulse', 'uRingW']);
    if (!sim || !glass) return false;
    progs = { sim, glass };
    g.bindVertexArray(g.createVertexArray());
    g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer());
    g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW);
    g.enableVertexAttribArray(0);
    g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0);
    tex = g.createTexture();
    g.bindTexture(g.TEXTURE_2D, tex);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, 1, 1, 0, g.RGBA, g.UNSIGNED_BYTE, new Uint8Array([7, 9, 11, 255]));
    param(g);
    texW = 0;
    texH = 0;
    wordTex = g.createTexture();
    g.bindTexture(g.TEXTURE_2D, wordTex);
    g.texImage2D(g.TEXTURE_2D, 0, g.R8, 1, 1, 0, g.RED, g.UNSIGNED_BYTE, new Uint8Array([0]));
    param(g);
    if (word) uploadWord();
    // The site's greys, read from its tokens.
    g.useProgram(glass.p);
    g.uniform3fv(glass.u.uG0, hex('--base-900'));
    g.uniform3fv(glass.u.uG1, hex('--rule'));
    g.uniform3fv(glass.u.uG2, hex('--readout'));
    g.uniform3fv(glass.u.uInk, hex('--ink'));
    g.uniform1i(glass.u.uVideo, 0);
    g.uniform1i(glass.u.uMask, 1);
    g.uniform1i(glass.u.uWord, 2);
    g.useProgram(sim.p);
    g.uniform1i(sim.u.uPrev, 0);
    masks = [];
    mw = 0;
    sizeMask();
    fresh = true;
    return true;
  }

  /** Draws KEYSTROKE in the site's data font, once the font is in, white on black, one row the width of the word. */
  async function makeWord(): Promise<void> {
    const stack = getComputedStyle(document.documentElement).getPropertyValue('--font-data').trim() || 'monospace';
    const font = `500 26px ${stack}`;
    try {
      await document.fonts.load(font, WORD);
    } catch {
      // Drawn in the fallback face.
    }
    const c = document.createElement('canvas');
    const x = c.getContext('2d');
    if (!x) return;
    x.font = font;
    c.width = Math.ceil(x.measureText(WORD).width);
    c.height = WORD_H;
    // Setting the size cleared the context, its font too.
    x.fillStyle = '#000';
    x.fillRect(0, 0, c.width, c.height);
    x.font = font;
    x.fillStyle = '#fff';
    x.textBaseline = 'alphabetic';
    x.fillText(WORD, 0, 24);
    word = c;
    uploadWord();
  }
  function uploadWord(): void {
    const g = gl;
    if (!g || lost || !word || !wordTex) return;
    g.bindTexture(g.TEXTURE_2D, wordTex);
    g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, false);
    g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    g.texImage2D(g.TEXTURE_2D, 0, g.R8, g.RED, g.UNSIGNED_BYTE, word);
    g.generateMipmap(g.TEXTURE_2D);
    // Along the tear the word repeats; a tear is shorter than the texture, so it is read from its smaller levels.
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR_MIPMAP_LINEAR);
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.REPEAT);
  }

  function sizeMask(): void {
    const g = gl;
    if (!g || lost || !progs) return;
    const div = light ? 3 : 4;
    const w = Math.max(8, Math.round(W / div));
    const h = Math.max(8, Math.round(H / div));
    if (masks.length && w === mw && h === mh) return;
    for (const t of masks) {
      g.deleteTexture(t.tex);
      g.deleteFramebuffer(t.fbo);
    }
    mw = w;
    mh = h;
    masks = [0, 1].map(() => {
      const t = g.createTexture()!;
      g.bindTexture(g.TEXTURE_2D, t);
      if (packed) g.texImage2D(g.TEXTURE_2D, 0, g.RGBA8, w, h, 0, g.RGBA, g.UNSIGNED_BYTE, null);
      else g.texImage2D(g.TEXTURE_2D, 0, g.RGBA16F, w, h, 0, g.RGBA, g.HALF_FLOAT, null);
      param(g);
      const fbo = g.createFramebuffer()!;
      g.bindFramebuffer(g.FRAMEBUFFER, fbo);
      g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, t, 0);
      g.clearColor(0, packed ? 0.5 : 0, packed ? 0.5 : 0, 0);
      g.clear(g.COLOR_BUFFER_BIT);
      return { tex: t, fbo };
    });
    g.bindFramebuffer(g.FRAMEBUFFER, null);
    cur = 0;
    fresh = true;
  }

  /** What the texture holds: a frame of the video, or the poster. */
  let inTex: 'video' | 'poster' | null = null;
  /** Puts the newest frame of the footage (or the poster) in the texture. True when there is a picture. */
  function upload(g: GL): boolean {
    const vid = videoReady && video !== null && video.readyState >= 2;
    const src: TexImageSource | null = vid ? video : posterReady ? poster : null;
    if (!src) return false;
    if (fresh || !texW) {
      const w = src instanceof HTMLVideoElement ? src.videoWidth : src.naturalWidth;
      const h = src instanceof HTMLVideoElement ? src.videoHeight : src.naturalHeight;
      if (!w || !h) return false;
      fresh = false;
      g.bindTexture(g.TEXTURE_2D, tex);
      g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, false);
      g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      if (w === texW && h === texH) g.texSubImage2D(g.TEXTURE_2D, 0, 0, 0, g.RGBA, g.UNSIGNED_BYTE, src);
      else {
        g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, src);
        texW = w;
        texH = h;
      }
      inTex = vid ? 'video' : 'poster';
    }
    return true;
  }

  /* ---------- The pointer, the demonstration and keystrokes ---------- */
  const ptr = { cx: 0, cy: 0, x: 0, y: 0, sx: 0, sy: 0, placed: false, dirty: false, touch: false, moved: 0 };
  let ghost: Stroke | null = null;
  let intro: 'pending' | 'running' | 'done' | 'skipped' = reduced ? 'skipped' : 'pending';
  let idleStrokes = 0;
  let lastTouch = 0;
  let nextIdle = 0;
  const pulses: { x: number; y: number; at: number }[] = [];
  let activeUntil = 0;
  let glow = 0;
  const vel = { x: 0, y: 0 };
  const cursor = { x: -1e4, y: -1e4, on: 0 };
  let down: { x: number; y: number; at: number } | null = null;

  const canvasTop = () => docTop - window.scrollY;
  /** The visitor has taken over: the demonstration is not needed, or stops where it is. */
  function took(now: number): void {
    if (intro === 'pending') intro = 'skipped';
    if (ghost) {
      if (ghost.kind === 'intro') intro = 'done';
      ghost = null;
    }
    lastTouch = now;
  }
  function place(x: number, y: number, touch: boolean): void {
    ptr.cx = x;
    ptr.cy = y;
    ptr.x = x;
    ptr.y = y - canvasTop();
    ptr.sx = ptr.x;
    ptr.sy = ptr.y;
    ptr.placed = true;
    ptr.dirty = false;
    ptr.touch = touch;
  }
  /** Where the mouse was first seen, and whether it has since moved far enough from there to count as the visitor's. */
  let origin: { x: number; y: number } | null = null;
  let tookOver = false;
  function onPointer(e: PointerEvent): void {
    if (e.pointerType === 'touch') return;
    const now = performance.now();
    // A browser sends a pointermove that has not moved at all: at load under a resting cursor, and after a scroll.
    // It places the pointer and lays nothing.
    const still = ptr.placed && !ptr.touch && e.clientX === ptr.cx && e.clientY === ptr.cy;
    if (!origin) origin = { x: e.clientX, y: e.clientY };
    // Off screen, the pointer is only followed: when the hero comes back, its path from where it was is not laid.
    if (!ptr.placed || ptr.touch || !running()) place(e.clientX, e.clientY, false);
    else if (!still) {
      ptr.cx = e.clientX;
      ptr.cy = e.clientY;
      ptr.dirty = true;
    }
    if (still) return;
    ptr.moved = now;
    // Only a real movement, a few pixels from where the mouse was first seen, takes over from the demonstration.
    if (tookOver || Math.hypot(e.clientX - origin.x, e.clientY - origin.y) > 6) {
      tookOver = true;
      took(now);
    }
    kick();
  }
  function onOut(e: PointerEvent): void {
    if (!e.relatedTarget && e.pointerType !== 'touch') ptr.placed = false;
  }
  function onTouchStart(e: TouchEvent): void {
    const t = e.touches[0];
    if (!t) return;
    place(t.clientX, t.clientY, true);
    took(performance.now());
    kick();
  }
  function onTouchMove(e: TouchEvent): void {
    const t = e.touches[0];
    if (!t) return;
    if (!ptr.placed) place(t.clientX, t.clientY, true);
    ptr.cx = t.clientX;
    ptr.cy = t.clientY;
    ptr.dirty = true;
    ptr.moved = performance.now();
    took(ptr.moved);
    kick();
  }
  function onTouchEnd(): void {
    ptr.placed = false;
    lastTouch = performance.now();
  }
  const onCopy = (t: EventTarget | null) => Boolean((t as Element | null)?.closest?.('a, button, .hb-h, .hb-lede, .hb-keys'));
  function keystroke(clientX: number, clientY: number): void {
    if (pulses.length >= 4) pulses.shift();
    const now = performance.now();
    pulses.push({ x: clientX, y: clientY - canvasTop(), at: now });
    activeUntil = Math.max(activeUntil, now + 1300);
    took(now);
    kick();
  }
  function onDown(e: PointerEvent): void {
    if (onCopy(e.target)) return;
    if (e.pointerType === 'touch') down = { x: e.clientX, y: e.clientY, at: performance.now() };
    else keystroke(e.clientX, e.clientY);
  }
  // A tap is a keystroke; a drag that scrolls the page is not (the browser cancels it).
  function onUp(e: PointerEvent): void {
    if (e.pointerType !== 'touch' || !down) return;
    if (performance.now() - down.at < 450 && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 12) keystroke(down.x, down.y);
    down = null;
  }

  /** The demonstration: one short stroke over the keyboard, away from the copy. */
  function introStroke(now: number): Stroke | null {
    const fw = free.x1 - free.x0;
    const fh = free.y1 - free.y0;
    if (fw < 160 || fh < 90) return null;
    const { x0, y0 } = free;
    return wide
      ? { kind: 'intro', x0: x0 + fw * 0.04, y0: y0 + fh * 0.52, x1: x0 + fw * 0.4, y1: y0 + fh * 0.86, x2: x0 + fw * 0.95, y2: y0 + fh * 0.2, at: now, dur: 1500, r: 1, sx: NaN, sy: NaN }
      : { kind: 'intro', x0: x0 + fw * 0.02, y0: y0 + fh * 0.74, x1: x0 + fw * 0.5, y1: y0 - fh * 0.1, x2: x0 + fw * 0.98, y2: y0 + fh * 0.66, at: now, dur: 1400, r: 1, sx: NaN, sy: NaN };
  }
  /** On a touch screen, while nobody touches it: a small slow stroke somewhere in the free space. */
  function idleStroke(now: number): Stroke | null {
    const fw = free.x1 - free.x0;
    const fh = free.y1 - free.y0;
    if (fw < 160 || fh < 90) return null;
    const n = idleStrokes + 1;
    const len = fw * (0.34 + rand(n) * 0.16);
    const a = (rand(n + 7) - 0.5) * 0.8 + (rand(n + 3) < 0.5 ? 0 : Math.PI);
    const cx = free.x0 + fw * (0.3 + rand(n + 11) * 0.4);
    const cy = free.y0 + fh * (0.3 + rand(n + 13) * 0.4);
    const dx = (Math.cos(a) * len) / 2;
    const dy = (Math.sin(a) * len) / 2;
    const bow = (rand(n + 17) - 0.5) * len * 0.6;
    return { kind: 'idle', x0: cx - dx, y0: cy - dy, x1: cx - Math.sin(a) * bow, y1: cy + Math.cos(a) * bow, x2: cx + dx, y2: cy + dy, at: now, dur: 2000, r: 0.72, sx: NaN, sy: NaN };
  }
  function strokeAt(s: Stroke, time: number): [number, number] {
    const e = easeInOut((time - s.at) / s.dur);
    const a = (1 - e) * (1 - e);
    const b = 2 * (1 - e) * e;
    const c = e * e;
    return [a * s.x0 + b * s.x1 + c * s.x2, a * s.y0 + b * s.y1 + c * s.y2];
  }

  /* ---------- The trail ---------- */
  const seg = new Float32Array(8);
  const segP = new Float32Array(8);
  const pulseU = new Float32Array(16);
  let simT = 0;

  /** Lays a brush along a path walked in one step: stronger and a touch wider the faster it went. */
  function brush(i: number, ax: number, ay: number, bx: number, by: number, r: number): void {
    const len = Math.hypot(bx - ax, by - ay);
    if (len < 0.3) {
      segP[i * 4 + 1] = 0;
      return;
    }
    const speed = len / (STEP / 1000);
    seg.set([ax, ay, bx, by], i * 4);
    segP.set([r * (0.82 + 0.18 * smooth(60, 700, speed)), 0.62 + 0.38 * smooth(60, 520, speed), (bx - ax) / (STEP / 1000), (by - ay) / (STEP / 1000)], i * 4);
  }

  function simulate(g: GL, n: number): void {
    if (!progs || masks.length < 2) return;
    const p = progs.sim;
    g.useProgram(p.p);
    g.viewport(0, 0, mw, mh);
    g.uniform2f(p.u.uRes, W, H);
    g.uniform1f(p.u.uDt, STEP / 1000);
    g.uniform4f(p.u.uBox, keep.x0, keep.y0, keep.x1, keep.y1);
    g.uniform1f(p.u.uBar, barH);
    g.activeTexture(g.TEXTURE0);
    const px0 = ptr.sx;
    const py0 = ptr.sy;
    for (let k = 0; k < n; k++) {
      simT += STEP;
      // The pointer's path since the last step, shared out evenly over this frame's steps.
      if (ptr.placed && ptr.dirty) {
        const a = k / n;
        const b = (k + 1) / n;
        brush(0, px0 + (ptr.x - px0) * a, py0 + (ptr.y - py0) * a, px0 + (ptr.x - px0) * b, py0 + (ptr.y - py0) * b, brushR * (ptr.touch ? 0.9 : 1));
      } else segP[1] = 0;
      // The stroke drawing itself, where it is at this step's own time.
      if (ghost) {
        const [x, y] = strokeAt(ghost, simT);
        if (Number.isNaN(ghost.sx)) {
          ghost.sx = x;
          ghost.sy = y;
        }
        brush(1, ghost.sx, ghost.sy, x, y, brushR * ghost.r);
        ghost.sx = x;
        ghost.sy = y;
      } else segP[5] = 0;
      if (segP[1] > 0 || segP[5] > 0) activeUntil = Math.max(activeUntil, simT + SETTLE);
      g.uniform4fv(p.u.uSeg, seg);
      g.uniform4fv(p.u.uSegP, segP);
      g.bindFramebuffer(g.FRAMEBUFFER, masks[1 - cur].fbo);
      g.bindTexture(g.TEXTURE_2D, masks[cur].tex);
      g.drawArrays(g.TRIANGLES, 0, 3);
      cur = 1 - cur;
    }
    if (ptr.dirty && n > 0) {
      ptr.sx = ptr.x;
      ptr.sy = ptr.y;
      ptr.dirty = false;
    }
    g.bindFramebuffer(g.FRAMEBUFFER, null);
  }

  /** Fits the frame to cover the canvas: its size on the canvas (px) and where its top-left corner falls. */
  function fit(): { dw: number; dh: number; ox: number; oy: number } {
    const s = Math.max(W / texW, H / texH);
    const dw = texW * s;
    const dh = texH * s;
    return { dw, dh, ox: (W - dw) / 2, oy: (H - dh) / 2 };
  }

  function draw(now: number): boolean {
    const g = gl;
    if (!g || lost || !progs) return false;
    if (!upload(g)) return false;
    const p = progs.glass;
    g.bindFramebuffer(g.FRAMEBUFFER, null);
    g.viewport(0, 0, canvas!.width, canvas!.height);
    g.useProgram(p.p);
    g.activeTexture(g.TEXTURE0);
    g.bindTexture(g.TEXTURE_2D, tex);
    g.activeTexture(g.TEXTURE1);
    g.bindTexture(g.TEXTURE_2D, masks[cur].tex);
    g.activeTexture(g.TEXTURE2);
    g.bindTexture(g.TEXTURE_2D, wordTex);
    g.activeTexture(g.TEXTURE0);
    const d = canvas!.width / W;
    const f = fit();
    g.uniform2f(p.u.uRes, W, H);
    g.uniform4f(p.u.uCover, 1 / f.dw, 1 / f.dh, -f.ox / f.dw, -f.oy / f.dh);
    // The duplicate's corruption: a block, how far the ghosts split, and the word's width along a wide tear.
    const [bw, bh, split] = phone ? [40, 20, 5] : light ? [48, 24, 6] : [56, 28, 8];
    g.uniform4f(p.u.uGlitch, bw, bh, split, word ? (word.width * WIDE) / WORD_H : 0);
    g.uniform2f(p.u.uCell, phone ? 9 : 10, phone ? 16 : 18);
    g.uniform1f(p.u.uDpr, d);
    g.uniform1f(p.u.uTime, now / 1000);
    g.uniform4f(p.u.uPtr, cursor.x, cursor.y, glow, cursor.on);
    g.uniform2f(p.u.uVel, vel.x, vel.y);
    const a = -2.25 + 0.35 * Math.sin(now / 1000 * 0.13);
    g.uniform2f(p.u.uLight, Math.cos(a), Math.sin(a));
    g.uniform4f(p.u.uCopy, box.x0, box.y0, box.x1, box.y1);
    g.uniform4f(p.u.uKeep, keep.x0, keep.y0, keep.x1, keep.y1);
    g.uniform3f(p.u.uShade, barH, CAP, phone ? 90 : 150);
    g.uniform2f(p.u.uLook, phone ? 20 : light ? 24 : 30, phone ? 10 : light ? 12 : 14);
    // The keystrokes' rings: they spread fast and slow down, and fade as they go.
    pulseU.fill(0);
    pulses.forEach((q, i) => {
      const t = (now - q.at) / 1000;
      if (t >= 0) pulseU.set([q.x, q.y, 20 + ringR * (1 - Math.exp(-t * 2.4)), 0.95 * (1 - smooth(0.1, 1.15, t))], i * 4);
    });
    g.uniform4fv(p.u.uPulse, pulseU);
    g.uniform1f(p.u.uRingW, phone ? 22 : 30);
    g.drawArrays(g.TRIANGLES, 0, 3);
    frames++;
    if (debug) (canvas as HTMLCanvasElement & { hbFrames?: number }).hbFrames = frames;
    if (!shown) {
      shown = true;
      canvas!.classList.add('is-on');
    }
    return true;
  }

  /* ---------- The loop ---------- */
  let frames = 0;
  let shown = false;
  let raf = 0;
  let last = 0;
  /** The 60-a-second beat the frames are drawn on, whatever the display's own rate. */
  let beat = 0;
  const BEAT = 1000 / 60;
  let wake = 0;
  let visible = true;
  let slowFrames = 0;
  let timed = 0;
  let timedFrames = 0;

  /** A stroke may draw itself: a touch screen, not paused, not yet three of them, and the demonstration over. */
  const idleDue = () => coarse && !held && idleStrokes < IDLE_MAX && !ghost && intro !== 'pending' && intro !== 'running';

  function frame(now: number): void {
    raf = 0;
    if (!running()) return;
    // No more than 60 frames a second: on a faster display, the frames between beats are passed over.
    if (beat && now - beat < BEAT - 1) {
      raf = requestAnimationFrame(frame);
      return;
    }
    beat = beat && now - beat < BEAT * 2 ? beat + BEAT : now;
    const g = gl!;
    const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016);
    if (!last) {
      simT = now;
      // Back from rest: the cursor starts where it is, not from where it was.
      cursor.x = -1e4;
      cursor.y = -1e4;
    }
    last = now;
    const tau = (now - t0) / 1000;

    // The demonstration, and on a touch screen the strokes that draw themselves while nobody touches it.
    if (intro === 'pending' && tau >= INTRO_AT && shown) {
      ghost = introStroke(now);
      intro = ghost ? 'running' : 'done';
      nextIdle = now + IDLE;
    }
    if (ghost && now > ghost.at + ghost.dur) {
      if (ghost.kind === 'intro') intro = 'done';
      ghost = null;
    }
    if (idleDue() && now - lastTouch > IDLE && now >= nextIdle) {
      ghost = idleStroke(now);
      if (ghost) idleStrokes++;
      nextIdle = now + IDLE + 2000;
    }
    // Without frame callbacks, the footage has a new frame when its clock has moved.
    if (video && !rvfc && videoReady && video.currentTime !== lastTime) {
      lastTime = video.currentTime;
      fresh = true;
    }

    // Where the pointer is on the canvas now (the page may have scrolled under it).
    const top = canvasTop();
    ptr.x = ptr.cx;
    ptr.y = ptr.cy - top;
    // Scrolling under a still pointer lays nothing: only the pointer's own movement does.
    if (!ptr.dirty) {
      ptr.sx = ptr.x;
      ptr.sy = ptr.y;
    }

    // The cursor and the light follow the stroke drawing itself, or the pointer.
    let cx = -1e4;
    let cy = -1e4;
    let since = 1e9;
    if (ghost) {
      [cx, cy] = strokeAt(ghost, now);
      since = 0;
    } else if (ptr.placed) {
      cx = ptr.x;
      cy = ptr.y;
      since = now - ptr.moved;
    }
    const k = 1 - Math.exp(-dt * 12);
    const tx = cx > -1e3 && cursor.x > -1e3 ? (cx - cursor.x) / Math.max(dt, 1e-3) : 0;
    const ty = cy > -1e3 && cursor.y > -1e3 ? (cy - cursor.y) / Math.max(dt, 1e-3) : 0;
    vel.x += (tx - vel.x) * k;
    vel.y += (ty - vel.y) * k;
    cursor.x = cx;
    cursor.y = cy;
    // Solid while it moves, then a hard blink: 530 ms on, 530 ms off.
    cursor.on = cx > -1e3 && Math.floor(since / 530) % 2 === 0 ? 1 : 0;
    glow += ((cx > -1e3 && cy > barH && cy < H ? 1 : 0) - glow) * (1 - Math.exp(-dt * 5));

    const active = now < activeUntil || ghost !== null || (ptr.placed && ptr.dirty) || pulses.length > 0;
    let steps = 0;
    if (active) {
      while (now - simT >= STEP && steps < 4) steps++;
      if (now - simT - steps * STEP > STEP) simT = now - steps * STEP;
      if (steps) simulate(g, steps);
    } else simT = now;
    for (let i = pulses.length - 1; i >= 0; i--) if (now - pulses[i].at > 1250) pulses.splice(i, 1);

    // At rest only a new frame of the footage needs drawing.
    if (active || fresh || !shown) {
      draw(now);
      // If the device cannot hold the frame rate while the glass is working, draw fewer pixels.
      if (active && tau > 2.5 && dpr > 1) {
        timed += dt;
        timedFrames++;
        if (dt > 0.026) slowFrames++;
        if (timed > 2) {
          if (slowFrames / timedFrames > 0.5) {
            dprCap = Math.max(1, dpr - 0.25);
            measure();
          }
          timed = 0;
          timedFrames = 0;
          slowFrames = 0;
        }
      }
    }

    // Keep going while anything moves. At rest, stop: a new frame of the footage, the pointer, a touch or the next
    // stroke that draws itself starts the loop again.
    const busy = active || ghost !== null || intro === 'pending' || !shown || fresh || (video !== null && !rvfc && !video.paused);
    if (busy) raf = requestAnimationFrame(frame);
    else if (idleDue()) wakeAt(Math.max(nextIdle, lastTouch + IDLE + 1));
  }
  function wakeAt(t: number): void {
    clearTimeout(wake);
    wake = window.setTimeout(() => {
      wake = 0;
      kick();
    }, Math.max(0, t - performance.now()));
  }
  const running = () => visible && !document.hidden && !lost && mode === 'live';
  function kick(): void {
    if (mode === 'still') {
      drawStill();
      return;
    }
    if (!raf && running()) {
      last = 0;
      beat = 0;
      raf = requestAnimationFrame(frame);
    }
  }
  function drawStill(): void {
    if (lost) return;
    measure();
    draw(0);
  }
  function sync(): void {
    if (running()) {
      // Whatever the pointer did while the hero was away is not laid when it comes back.
      ptr.dirty = false;
      play();
      kick();
    } else {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      if (mode !== 'flat' || !visible || document.hidden) pause();
      else play();
    }
  }

  /* ---------- The fallback ---------- */
  let mode: 'live' | 'still' | 'flat' = reduced ? 'still' : 'live';
  function flat(): void {
    mode = 'flat';
    section!.classList.add('hb-flat');
    section!.dataset.glass = 'flat';
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    if (video && visible && !document.hidden) play();
  }

  /* ---------- Start ---------- */
  gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, premultipliedAlpha: false, preserveDrawingBuffer: false, powerPreference: light ? 'default' : 'high-performance' });
  measure();
  let restoreTo: 'live' | 'still' | 'flat' = mode;
  if (!gl || !initGL()) {
    flat();
  } else {
    section.dataset.glass = mode;
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      lost = true;
      restoreTo = mode;
      flat();
    });
    canvas.addEventListener('webglcontextrestored', () => {
      lost = false;
      if (!initGL()) return;
      section.classList.remove('hb-flat');
      mode = restoreTo;
      section.dataset.glass = mode;
      measure();
      if (mode === 'still') drawStill();
      else sync();
    });
  }

  // The word for the duplicate's tears: only where there is glass to tear.
  if (mode === 'live') makeWord().catch(() => {});

  const io = new IntersectionObserver((entries) => {
    visible = entries.some((en) => en.isIntersecting);
    sync();
  });
  io.observe(section);
  document.addEventListener('visibilitychange', sync);

  let resizeAsk = 0;
  const onResize = () => {
    if (resizeAsk) return;
    resizeAsk = requestAnimationFrame(() => {
      resizeAsk = 0;
      measure();
      if (mode === 'still') drawStill();
    });
  };
  new ResizeObserver(onResize).observe(section);
  new ResizeObserver(onResize).observe(copy);
  document.fonts?.ready.then(onResize).catch(() => {});

  if (!reduced) {
    window.addEventListener('pointermove', onPointer, { passive: true });
    window.addEventListener('pointerout', onOut, { passive: true });
    section.addEventListener('pointerdown', onDown, { passive: true });
    section.addEventListener('pointerup', onUp, { passive: true });
    section.addEventListener('pointercancel', () => (down = null), { passive: true });
    section.addEventListener('touchstart', onTouchStart, { passive: true });
    section.addEventListener('touchmove', onTouchMove, { passive: true });
    section.addEventListener('touchend', onTouchEnd, { passive: true });
    section.addEventListener('touchcancel', onTouchEnd, { passive: true });
  }
  // Pause motion (WCAG 2.2.2): the footage, the demonstration and the strokes that draw themselves. The visitor's
  // own strokes and keystrokes still draw while it is paused: they move only when the visitor moves.
  const button = section.querySelector<HTMLButtonElement>('.hb-pause');
  if (button && !reduced && (video || mode === 'live')) {
    button.hidden = false;
    button.addEventListener('click', () => {
      held = !held;
      button.setAttribute('aria-pressed', String(held));
      if (held) {
        if (intro === 'pending') intro = 'skipped';
        if (ghost) {
          if (ghost.kind === 'intro') intro = 'done';
          ghost = null;
        }
        clearTimeout(wake);
        pause();
      } else {
        nextIdle = performance.now() + IDLE;
        // Pressing the button is itself the visitor asking for the footage.
        refused = false;
        disarm();
        if (wanted()) play();
        kick();
      }
    });
  }

  if (mode === 'still') drawStill();
  else sync();

  // For the project's own tests (tools/hero-b-test.mjs), in a browser driven by a program only.
  if (debug) {
    /** The trail's texels in a box (CSS px; the whole canvas by default): the sum, the largest and the smallest. */
    const readMask = (x0 = 0, y0 = 0, x1 = W, y1 = H) => {
      const g = gl;
      if (!g || lost || masks.length < 2) return { sum: 0, max: 0, min: 0 };
      const n = mw * mh * 4;
      const data = packed ? new Uint8Array(n) : new Float32Array(n);
      g.bindFramebuffer(g.FRAMEBUFFER, masks[cur].fbo);
      g.readPixels(0, 0, mw, mh, g.RGBA, packed ? g.UNSIGNED_BYTE : g.FLOAT, data);
      g.bindFramebuffer(g.FRAMEBUFFER, null);
      let sum = 0;
      let max = 0;
      let min = Infinity;
      for (let j = 0; j < mh; j++) {
        const y = (1 - (j + 0.5) / mh) * H;
        if (y < y0 || y > y1) continue;
        for (let i = 0; i < mw; i++) {
          const x = ((i + 0.5) / mw) * W;
          if (x < x0 || x > x1) continue;
          const v = data[(j * mw + i) * 4] / (packed ? 255 : 1);
          sum += v;
          if (v > max) max = v;
          if (v < min) min = v;
        }
      }
      return { sum, max, min: min === Infinity ? 0 : min };
    };
    (window as unknown as { __hb: unknown }).__hb = {
      maskSum: () => readMask().sum,
      maskIn: (x0: number, y0: number, x1: number, y1: number) => readMask(x0, y0 - canvasTop(), x1, y1 - canvasTop()),
      state: () => ({
        mode, frames, intro, idleStrokes, ghost: ghost?.kind ?? null, pulses: pulses.length, packed, lean, held, looping: raf !== 0 || wake !== 0,
        video: video ? (video.paused ? 'paused' : 'playing') : 'none', retry: armed,
        texture: inTex, fit: texW ? fit() : null, word: word ? word.width : 0,
        box: { ...box }, keep: { ...keep }, free: { ...free },
      }),
    };
  }
}
