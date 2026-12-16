// The footage for the homepage hero (docs/ab-homepage.md has its history).
//
//   node tools/hero-b-encode.mjs <clip>          encode a clip into the four files
//   node tools/hero-b-encode.mjs --placeholder   make a grey stand-in clip first, then encode it
//
// Writes, in public/media/hero-b/:
//   keys-1080.mp4     1920x1080, desktop, about 2.5 MB at most
//   keys-720.mp4      1280x720, phones and tablets, about 1.2 MB at most
//   keys-poster.webp  the first frame, 1920x1080
//   keys-poster.jpg   the same, for a browser without WebP
//
// Both videos are H.264 (High profile), yuv420p, at the clip's own frame rate, with no
// sound track, and with the index at the front of the file (+faststart) so a
// browser can start playing before the whole file is in. The picture is made
// grey on the way in (luminance only): the page grades it into the site's
// greys, and a clip with no colour in it is also smaller. Each video is
// encoded at a constant quality (CRF); if the result is over its budget, it is
// encoded again a step lower until it fits.
//
// Options:
//   --seconds=8      keep only the first n seconds of the clip (default: all of it)
//   --start=0        start this many seconds into the clip
//   --loop-fade=1    seconds of the clip's end faded into its start, so the loop has no jump (default 1;
//                    0 turns it off). An AI clip asked to end where it began still drifts a little; this
//                    removes the cut. The result is that many seconds shorter.
//
// ffmpeg: the FFMPEG environment variable if set, else the ffmpeg-static package if it is in node_modules
// (`npm install --no-save ffmpeg-static`, which leaves package.json alone), else ffmpeg on the PATH. It is
// not a dependency of the site: the encoded files are committed, so a build never needs it.
//
// The placeholder is a dark keyboard seen close up at an angle, a light
// passing slowly over it and keys going down, drawn here frame by frame and
// made to loop: the last frame leads back into the first. It is a stand-in
// until the real clip is generated, and is written to renders/hero-b/ (kept
// out of git) before it is encoded like any other clip.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdir, stat } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const load = createRequire(import.meta.url);
function findFfmpeg() {
  if (process.env.FFMPEG) return process.env.FFMPEG;
  try {
    return load('ffmpeg-static');
  } catch {
    return 'ffmpeg';
  }
}
const ffmpeg = findFfmpeg();
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'public', 'media', 'hero-b');
const scratch = join(root, 'renders', 'hero-b');

const args = process.argv.slice(2);
const opt = (name) => args.find((a) => a.startsWith(`--${name}=`))?.split('=')[1];
const placeholder = args.includes('--placeholder');
const clip = args.find((a) => !a.startsWith('--'));
if (!placeholder && !clip) {
  console.log('Usage: node tools/hero-b-encode.mjs <clip>   or   node tools/hero-b-encode.mjs --placeholder');
  process.exit(1);
}

const KB = 1024;
const MB = 1024 * KB;
const TARGETS = [
  { file: 'keys-1080.mp4', w: 1920, h: 1080, budget: 2.5 * MB, crf: 23, level: '4.1' },
  { file: 'keys-720.mp4', w: 1280, h: 720, budget: 1.2 * MB, crf: 24, level: '3.1' },
];

function run(argv, input) {
  return new Promise((ok, fail) => {
    const p = spawn(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', ...argv], { stdio: [input ? 'pipe' : 'ignore', 'inherit', 'inherit'] });
    p.on('error', fail);
    p.on('close', (code) => (code === 0 ? ok() : fail(new Error(`ffmpeg exited with ${code}`))));
    if (input) input(p.stdin).catch(fail);
  });
}

const size = async (file) => (await stat(file)).size;
const fmt = (bytes) => (bytes >= MB ? `${(bytes / MB).toFixed(2)} MB` : `${Math.round(bytes / KB)} KB`);

/* ---------- The placeholder ---------- */

async function makePlaceholder(file) {
  const W = 1280;
  const H = 720;
  const FPS = 30;
  const SECONDS = 8;
  const FRAMES = FPS * SECONDS;
  const TAU = Math.PI * 2;
  const smooth = (a, b, x) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  const hash = (a, b) => {
    const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
    return s - Math.floor(s);
  };
  // A rounded square, signed: negative inside. Half size hs, corner radius r.
  const box = (x, y, hs, r) => {
    const qx = Math.abs(x) - hs + r;
    const qy = Math.abs(y) - hs + r;
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
  };
  const STAGGER = [0, 0.25, 0.5, 0.8, 0.15, 0.6];
  const focal = 750; // pixels
  const camH = 3; // the camera's height over the keys, in key pitches
  const horizon = -60; // the plane's horizon, just above the frame: a low angle, the far keys lost in the dark
  const focus = (camH * focal) / (H * 0.62 - horizon); // in focus a little below the middle

  const frame = Buffer.alloc(W * H);
  console.log(`Drawing the placeholder: ${FRAMES} frames at ${W}x${H}...`);
  await mkdir(dirname(file), { recursive: true });
  await run(
    ['-f', 'rawvideo', '-pix_fmt', 'gray', '-s', `${W}x${H}`, '-r', String(FPS), '-i', '-',
      '-vf', 'gblur=sigma=0.6', '-c:v', 'libx264', '-preset', 'medium', '-crf', '10', '-pix_fmt', 'yuv420p', file],
    async (stdin) => {
      for (let f = 0; f < FRAMES; f++) {
        const ph = f / FRAMES; // 0..1 over the loop
        const camX = 0.45 * Math.sin(TAU * ph);
        const camZ = 0.35 * Math.sin(TAU * ph + 1.3);
        const lx = 3.2 * Math.sin(TAU * ph + 0.6);
        const lz = focus + 1.6 * Math.cos(TAU * ph);
        for (let y = 0; y < H; y++) {
          const v = y - horizon;
          const z = (camH * focal) / v;
          const foot = z / focal; // one pixel, in key pitches
          const defocus = Math.abs(z - focus) / focus;
          const soft = 0.01 + defocus * 0.16 + foot * 0.8;
          const wz = z + camZ;
          const row = Math.floor(wz);
          const fz = wz - row;
          const st = STAGGER[((row % 6) + 6) % 6];
          const fog = 1 - smooth(focus * 0.9, focus * 2.4, z) * 0.75;
          for (let x = 0; x < W; x++) {
            const wx = ((x - W / 2) * z) / focal + camX + st;
            const col = Math.floor(wx);
            const fx = wx - col;
            // Each key goes down once or twice in the loop, at its own moment.
            const n = 1 + Math.floor(hash(col, row) * 2);
            const at = hash(row * 3.1, col * 1.7);
            let k = (ph * n + at) % 1;
            const press = k < 0.045 ? Math.sin((k / 0.045) * Math.PI) : 0;
            const pressed = press * (hash(col + 9, row) > 0.62 ? 1 : 0);
            const kx = fx - 0.5;
            const kz = fz - 0.5 - pressed * 0.035;
            const sd = box(kx, kz, 0.42, 0.1);
            const face = smooth(soft, -soft, sd);
            // The top of the cap is dished: darker in the middle, lighter towards its far edge.
            const dish = 0.85 + 0.25 * (0.5 - kz) - 0.2 * Math.exp(-(kx * kx + kz * kz) * 14);
            const dx = wx - st - lx;
            const dz = wz - lz;
            const light = Math.exp(-(dx * dx + dz * dz) / 4.5);
            // The cap's near edge catches the light: a thin bright line along it.
            const lip = smooth(-0.06 - soft, -0.01, sd) * smooth(soft + 0.02, 0, sd) * smooth(-0.1, 0.35, kz);
            let lum = face * (0.045 + 0.5 * light) * dish * (1 - 0.6 * pressed) + lip * (0.06 + 0.55 * light) * (1 - pressed);
            lum += (1 - face) * 0.012 * (0.6 + light);
            lum *= fog;
            // The edges of the frame fall off, as a lens does.
            const ex = (x / W - 0.5) * 1.6;
            const ey = (y / H - 0.5) * 1.6;
            lum *= 1 - 0.35 * Math.min(1, ex * ex + ey * ey);
            frame[y * W + x] = Math.max(0, Math.min(255, Math.round(Math.pow(Math.max(lum, 0), 1 / 1.35) * 255)));
          }
        }
        if (!stdin.write(frame)) await new Promise((ok) => stdin.once('drain', ok));
        if (f % 30 === 29) process.stdout.write(`  ${f + 1}/${FRAMES}\n`);
      }
      stdin.end();
    },
  );
  return file;
}

/* ---------- Encoding ---------- */

/** The clip's length in seconds, read from ffmpeg's own report (ffmpeg-static has no ffprobe). */
function duration(file) {
  return new Promise((ok, fail) => {
    const p = spawn(ffmpeg, ['-hide_banner', '-i', file], { stdio: ['ignore', 'ignore', 'pipe'] });
    let text = '';
    p.stderr.on('data', (d) => (text += d));
    p.on('error', fail);
    p.on('close', () => {
      const m = /Duration: (\d+):(\d+):([\d.]+)/.exec(text);
      if (!m) return fail(new Error(`no duration for ${file}`));
      ok(+m[1] * 3600 + +m[2] * 60 + +m[3]);
    });
  });
}

/**
 * The clip made to loop: its first `fade` seconds are moved to the end and its old end is faded into them,
 * so the last frame leads straight back into the first. Written grey and nearly lossless, then encoded below.
 */
async function makeLoop(source, fade) {
  const start = Number(opt('start') ?? 0);
  const length = opt('seconds') ? Number(opt('seconds')) : (await duration(source)) - start;
  if (length < fade * 3) throw new Error(`the clip (${length.toFixed(2)} s) is too short for a ${fade} s loop fade`);
  const file = join(scratch, 'looped-source.mp4');
  await mkdir(scratch, { recursive: true });
  const graph =
    `[0:v]format=gray,setpts=PTS-STARTPTS,split[a][b];` +
    `[a]trim=start=${fade}:end=${length},setpts=PTS-STARTPTS[body];` +
    `[b]trim=start=0:end=${fade},setpts=PTS-STARTPTS[head];` +
    `[body][head]xfade=transition=fade:duration=${fade}:offset=${(length - 2 * fade).toFixed(3)},format=yuv420p[v]`;
  await run(['-ss', String(start), '-t', String(length), '-i', source, '-filter_complex', graph, '-map', '[v]', '-an',
    '-c:v', 'libx264', '-preset', 'slow', '-crf', '10', file]);
  console.log(`looped: ${(length - fade).toFixed(2)} s, the last ${fade} s faded into the start`);
  return file;
}

async function encode(source) {
  await mkdir(out, { recursive: true });
  const fade = Number(opt('loop-fade') ?? (placeholder ? 0 : 1));
  if (fade > 0) source = await makeLoop(source, fade);
  const trim = fade > 0 ? ['-i', source] : [...(opt('start') ? ['-ss', opt('start')] : []), '-i', source, ...(opt('seconds') ? ['-t', opt('seconds')] : [])];
  for (const t of TARGETS) {
    const file = join(out, t.file);
    // Cover the frame (no bars) and make it grey. The clip keeps its own frame rate: converting 24 to 30 judders.
    const vf = `scale=${t.w}:${t.h}:force_original_aspect_ratio=increase:flags=lanczos,crop=${t.w}:${t.h},format=gray,format=yuv420p`;
    let crf = t.crf;
    for (;;) {
      await run([...trim, '-an', '-vf', vf, '-c:v', 'libx264', '-preset', 'slow', '-profile:v', 'high', '-level:v', t.level,
        '-crf', String(crf), '-g', '60', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', file]);
      const bytes = await size(file);
      if (bytes <= t.budget || crf >= 36) {
        console.log(`${t.file}: ${fmt(bytes)} at CRF ${crf}${bytes > t.budget ? ' (still over budget: shorten the clip)' : ''}`);
        break;
      }
      crf += 2;
    }
  }
  // The poster is the desktop video's own first frame, so the swap from poster to video shows no change.
  const first = join(out, 'keys-1080.mp4');
  await run(['-i', first, '-frames:v', '1', '-c:v', 'libwebp', '-quality', '72', '-compression_level', '6', join(out, 'keys-poster.webp')]);
  await run(['-i', first, '-frames:v', '1', '-q:v', '4', join(out, 'keys-poster.jpg')]);
  for (const name of ['keys-poster.webp', 'keys-poster.jpg']) console.log(`${name}: ${fmt(await size(join(out, name)))}`);
  console.log(`Written to ${out}`);
}

const source = placeholder ? await makePlaceholder(join(scratch, 'placeholder-source.mp4')) : resolve(clip);
await encode(source);
