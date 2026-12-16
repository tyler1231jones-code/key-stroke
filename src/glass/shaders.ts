// The shaders of the homepage hero (src/glass/hero.ts draws with them).
//
// Every pass draws one triangle over its target and works in the canvas's own
// CSS pixels, y down, so the trail, the copy's box and the pointer share one
// set of numbers. There is one picture: the footage's current frame. The
// layer the glass reveals is that same frame read a second time, at the same
// place, and corrupted on the way, so it is the same keyboard, glitched, and
// it cannot drift from the footage around it.
//
//   SIM    the trail: a small texture (a quarter of the canvas each way, a
//          third on a phone or tablet) drawn into itself every 1/60 s.
//          r: how much glass there is; gb: how the liquid is moving (px/s,
//          over 1000); a: how fresh it is (1 where the brush has just been).
//          Each step carries it along its own movement a little (advection),
//          spreads it a little (diffusion) and drains it, so a stroke is gone
//          about a second after the pointer has passed. The brush is laid
//          along the whole path since the last step, so a fast stroke leaves
//          no gaps. Across the band of the copy's rows (from the screen's edge
//          to the copy's far side) and under the header the trail is drained
//          at once and nothing is laid, so the type is never crossed by it and
//          no stub of a stroke is left in the margin beside it.
//   GLASS  the picture. The footage, lightly graded into the site's greys.
//          Where there is trail, a liquid glass over the corrupted duplicate:
//          its edge is where the trail passes a threshold, its surface rises
//          from that edge in a quarter circle and bends the picture by its
//          slope, so the rim lenses hard and wipes from the footage to the
//          duplicate. The duplicate (corrupt()) is the frame pushed about in
//          blocks, some blocks read as coarse pixels, slices torn sideways,
//          split into a light and a dark ghost (a channel split, in greys),
//          pushed to hard, stepped greys and scanned; all of it changes twelve
//          times a second, and a few of the wide tears carry KEYSTROKE. The
//          glass is lit by a light that follows the pointer, with a bright
//          rim, a highlight and a thin dark line outside. Where the trail is
//          fresh, slices also tear with the pointer's speed, and a block
//          cursor blinks under the pointer. A keystroke (a click or a tap) is a
//          ring of the same glass, spreading from the point and fading; it is
//          added to the trail here, not laid in it, so it leaves nothing
//          behind. Last, a soft shade behind the copy and under the header
//          presses the footage's highlights down, so the type over it keeps
//          its contrast whatever the footage or the trail does.

export const VERT = `#version 300 es
in vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }`;

const COMMON = `#version 300 es
precision highp float;
out vec4 o;
uniform vec2 uRes;
const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
// CSS pixels (y down) to texture coordinates (y up).
vec2 uvOf(vec2 p) { return vec2(p.x, uRes.y - p.y) / uRes; }
float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
`;

/** The trail's step. `packed` when the target holds 8 bits a channel and the velocity is stored around 0.5. */
export const SIM = (packed: boolean) => `${COMMON}
uniform sampler2D uPrev;
uniform float uDt;
uniform vec4 uSeg[2];    // the brushes' paths this step: from xy to zw
uniform vec4 uSegP[2];   // radius, strength (0: none), velocity xy (px/s)
uniform vec4 uBox;       // where no glass may be: the band of the copy's rows, x0 y0 x1 y1
uniform float uBar;      // the header's depth

vec4 dec(vec4 s) { return ${packed ? 'vec4(s.r, s.gb * 2.0 - 1.0, s.a)' : 's'}; }
vec4 enc(vec4 s) { return ${packed ? 'vec4(s.r, s.gb * 0.5 + 0.5, s.a)' : 's'}; }

float segDist(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-4), 0.0, 1.0);
  return length(pa - ba * h);
}

// 1 across the copy's band and under the header, falling to 0 a little way out.
float keepOut(vec2 p) {
  vec2 c = (uBox.xy + uBox.zw) * 0.5, h = (uBox.zw - uBox.xy) * 0.5;
  vec2 q = abs(p - c) - h;
  float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
  return max(1.0 - smoothstep(0.0, 36.0, d), 1.0 - smoothstep(uBar, uBar + 36.0, p.y));
}

void main() {
  vec2 size = vec2(textureSize(uPrev, 0));
  vec2 uv = gl_FragCoord.xy / size;
  vec2 p = vec2(uv.x, 1.0 - uv.y) * uRes;
  vec2 tx = 1.0 / size;
  // Carried back along its own movement, then spread a little.
  vec2 v = dec(texture(uPrev, uv)).gb * 1000.0;
  vec2 b = uv - vec2(v.x, -v.y) * uDt / uRes;
  vec4 a = dec(texture(uPrev, b));
  vec4 n = (dec(texture(uPrev, b + vec2(tx.x, 0.0))) + dec(texture(uPrev, b - vec2(tx.x, 0.0)))
          + dec(texture(uPrev, b + vec2(0.0, tx.y))) + dec(texture(uPrev, b - vec2(0.0, tx.y)))) * 0.25;
  vec4 s = mix(a, n, 0.2);
  // Drained: from full, gone in about 1.3 seconds; a faint trail sooner.
  s.r = max(0.0, s.r - uDt * (0.25 + 1.5 * s.r));
  s.gb *= exp(-uDt * 3.0);
  s.a = max(0.0, s.a - uDt * 3.5);
  float k = keepOut(p);
  s.r *= exp(-uDt * 30.0 * k);

  for (int i = 0; i < 2; i++) {
    vec4 sp = uSegP[i];
    if (sp.y <= 0.0) continue;
    float d = segDist(p, uSeg[i].xy, uSeg[i].zw);
    float pr = sp.y * (1.0 - smoothstep(sp.x * 0.2, sp.x, d)) * (1.0 - k);
    s.r = max(s.r, pr);
    s.gb = mix(s.gb, clamp(sp.zw * 0.2 / 1000.0, -1.0, 1.0), pr * 0.6);
    s.a = max(s.a, pr);
  }
  o = enc(vec4(clamp(s.r, 0.0, 1.0), clamp(s.gb, -1.0, 1.0), clamp(s.a, 0.0, 1.0)));
}`;

// The depth (trail strength) at which the glass begins.
const EDGE = '0.1';

export const GLASS = `${COMMON}
uniform sampler2D uVideo, uMask, uWord;
uniform vec4 uCover;     // canvas px to the frame's texture coordinates (0..1, y down): scale xy, offset zw
uniform vec4 uGlitch;    // a block's size xy (px), how far the ghosts split (px), the word's width w (px; 0: no word yet)
uniform vec2 uCell;      // the block cursor's cell (px)
uniform float uDpr, uTime;
uniform vec4 uPtr;       // pointer (or the demonstration's) xy, light toward it z (0..1), cursor shown w (0 or 1)
uniform vec2 uVel;       // its velocity (px/s)
uniform vec2 uLight;     // where the light comes from with no pointer
uniform vec4 uCopy;      // the copy's box: x0 y0 x1 y1
uniform vec4 uKeep;      // where no glass may be: the band of the copy's rows, x0 y0 x1 y1
uniform vec3 uShade;    // the header's depth, the luminance cap, how far the shade reaches (px)
uniform vec3 uG0, uG1, uG2, uInk;
uniform vec2 uLook;      // the rim's lens (px), the bevel's width (px)
uniform vec4 uPulse[4];  // keystrokes: centre xy, ring radius z, strength w
uniform float uRingW;    // a keystroke ring's width (px)

// The footage's luminance at a point of the canvas (the texture's own edge clamps it).
float lumAt(vec2 p) { return dot(texture(uVideo, p * uCover.xy + uCover.zw).rgb, LUMA); }

// The footage, graded into the site's greys: luminance only, along the token ramp, lightly.
vec3 grade(float l) {
  float g = clamp(l, 0.0, 1.0);
  vec3 t = g < 0.5 ? mix(uG0, uG1, g * 2.0) : mix(uG1, uG2, g * 2.0 - 1.0);
  return mix(vec3(g), t, 0.55);
}

// The keystroke rings, kept off the copy's band and the header as the trail is.
float rings(vec2 p) {
  vec2 c = (uKeep.xy + uKeep.zw) * 0.5, h = (uKeep.zw - uKeep.xy) * 0.5;
  vec2 q = abs(p - c) - h;
  float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
  float keep = 1.0 - max(1.0 - smoothstep(0.0, 36.0, d), 1.0 - smoothstep(uShade.x, uShade.x + 36.0, p.y));
  float best = 0.0;
  for (int i = 0; i < 4; i++) {
    vec4 k = uPulse[i];
    if (k.w <= 0.0) continue;
    float x = (length(p - k.xy) - k.z) / uRingW;
    best = max(best, k.w * exp(-x * x));
  }
  return best < 0.004 ? 0.0 : best * keep;
}
// How much glass there is at p: the trail, or a keystroke's ring.
float field(vec2 p) { return max(texture(uMask, uvOf(p)).r, rings(p)); }

// The duplicate under the glass: the same frame, read at the same place (q: already bent by the rim and torn by the
// pointer), then corrupted. Laid out by where it is on the screen (p), so the blocks and slices stay square to it.
// Every part of it is chosen again twelve times a second. Luminance only: it is graded into the greys after.
const float WIDE = 16.0;  // a wide slice (px)
float corrupt(vec2 p, vec2 q) {
  float t = mod(floor(uTime * 12.0), 251.0);
  vec2 B = uGlitch.xy;
  vec2 s = q;
  // Blocks: about two in five shoved sideways by up to 0.6 of a block, and a little up or down.
  vec2 bi = floor(p / B);
  if (hash(bi + t * 0.731) < 0.4) s += vec2(hash(bi * 1.37 + t) - 0.5, (hash(bi + t * 0.29 + 3.1) - 0.5) * 0.3) * B * 1.2;
  // Half-size blocks shown as coarse pixels: each square of a grid reads one point of the frame.
  vec2 hi = floor(p / (B * 0.5));
  if (hash(hi * 2.31 + t * 0.37) < 0.12) {
    float px = B.y * 0.26;
    s = (floor(s / px) + 0.5) * px;
  }
  // Slices torn sideways: a few wide ones, and a scatter of thin ones.
  float b1 = floor(p.y / WIDE);
  float torn = step(0.86, hash(vec2(b1, t * 1.31)));
  s.x += torn * (hash(vec2(b1, t + 9.0)) - 0.5) * B.x * 1.6;
  float b2 = floor(p.y / 4.0);
  s.x += step(0.92, hash(vec2(b2, t * 0.71))) * (hash(vec2(b2, t + 4.0)) - 0.5) * B.x * 0.6;
  // Split into a light ghost on one side and a dark one on the other: a channel split, in greys.
  vec2 o = vec2(uGlitch.z * (0.6 + 0.8 * hash(vec2(t, 7.0))), 0.0);
  float l = lumAt(s);
  l = max(l, lumAt(s + o) * 0.9);
  l = min(l, lumAt(s - o) + 0.06);
  // Harder, then in steps (posterised), around the footage's own middle grey, so it is no lighter overall.
  l = clamp((l - 0.16) * 1.35 + 0.16, 0.0, 1.0);
  l = mix(l, floor(l * 7.0 + 0.5) / 7.0, 0.6);
  // KEYSTROKE in a few of the wide tears, as if typed into the slice and torn with it: one word in every three
  // words' length, some of its letters dropped.
  if (uGlitch.w > 0.0 && torn > 0.5 && hash(vec2(b1, t + 2.0)) < 0.3) {
    float x = (p.x + hash(vec2(b1, t + 5.0)) * 512.0) / uGlitch.w;
    float letter = floor(x) * 10.0 + floor(fract(x) * 10.0);
    if (mod(floor(x), 3.0) < 0.5 && hash(vec2(letter, t + b1)) > 0.3) {
      float ink = textureGrad(uWord, vec2(x, p.y / WIDE - b1), vec2(1.0 / uGlitch.w, 0.0), vec2(0.0, 1.0 / WIDE)).r;
      l = mix(l, l < 0.4 ? 0.78 : 0.06, ink * 0.45);
    }
  }
  // Scanlines: every third row of the screen's own pixels darker.
  return l * (1.0 - 0.3 * step(2.0, mod(gl_FragCoord.y, 3.0)));
}

float toLin(float c) { return c <= 0.04045 ? c / 12.92 : pow((c + 0.055) / 1.055, 2.4); }
float toSrgb(float c) { return c <= 0.0031308 ? c * 12.92 : 1.055 * pow(c, 1.0 / 2.4) - 0.055; }

void main() {
  vec2 p = vec2(gl_FragCoord.x, uRes.y * uDpr - gl_FragCoord.y) / uDpr;
  vec3 col = grade(lumAt(p));
  vec4 mk = texture(uMask, uvOf(p));
  float m = max(mk.r, rings(p));

  if (m > 0.004) {
    // The edge, from the trail's slope: a signed distance in px (positive outside) and the outward direction.
    vec2 ts = 1.0 / vec2(textureSize(uMask, 0));
    vec2 px = ts * uRes;
    float mx = field(p + vec2(px.x, 0.0)) - field(p - vec2(px.x, 0.0));
    float my = field(p + vec2(0.0, px.y)) - field(p - vec2(0.0, px.y));
    vec2 gm = vec2(mx, my) / (2.0 * px);
    float gl = max(length(gm), 1e-4);
    float d = clamp((${EDGE} - m) / gl, -300.0, 300.0);
    vec2 gn = -gm / gl;

    // The surface: a quarter circle in section from the edge to the bevel's depth, flat beyond.
    float R = uLook.y;
    float u = -d;
    float uc = clamp(u, 0.0, R);
    float hh = sqrt(max(2.0 * R * uc - uc * uc, 1e-3));
    float slope = u < R ? min((R - uc) / hh, 10.0) : 0.0;
    vec3 n = normalize(vec3(slope * gn, 1.0));
    float inside = clamp(0.5 - d * uDpr, 0.0, 1.0);

    // Where the trail is fresh, horizontal slices tear sideways with the pointer's speed. No colour, just shift.
    float fresh = mk.a;
    float tq = mod(floor(uTime * 18.0), 251.0);
    vec2 pg = p;
    if (fresh > 0.4) {
      float band = floor(p.y / 7.0);
      float hb = hash(vec2(band, tq));
      float torn = step(0.8, hb) * (fresh - 0.4) / 0.6;
      pg.x -= (clamp(uVel.x * 0.014, -22.0, 22.0) + sign(hb - 0.9) * 2.0) * torn;
    }
    // The rim is a lens: the picture is bent by the surface's slope, the same for every channel. Across the rim it
    // wipes from the footage to the corrupted duplicate, which fills the glass inside.
    vec2 q = pg - n.xy * uLook.x;
    float l = lumAt(q);
    float wipe = smoothstep(R * 0.15, R * 0.85, u);
    if (wipe > 0.0) l = mix(l, corrupt(p, q), wipe);
    vec3 g = grade(l) * 1.06 + uG1 * 0.035;

    // Light: a point carried above and to the left of the pointer, so every highlight moves with it.
    vec3 L = normalize(mix(vec3(uLight * 0.8, 0.6), normalize(vec3(uPtr.xy + vec2(-190.0, -240.0) - p, 280.0)), uPtr.z));
    vec2 ld = normalize(L.xy + vec2(1e-4, 0.0));
    float spec = pow(max(dot(n, normalize(L + vec3(0.0, 0.0, 1.0))), 0.0), 90.0) * 1.5;
    vec3 B = normalize(vec3(-ld * 0.8, 0.6));
    float back2 = pow(max(dot(n, normalize(B + vec3(0.0, 0.0, 1.0))), 0.0), 36.0) * 0.3;
    float tilt = 1.0 - n.z;
    float fres = pow(tilt, 2.4);
    float arc = pow(tilt, 6.0) * (0.45 + 1.0 * pow(max(dot(gn, ld), 0.0), 1.5));
    float gather = pow(max(dot(gn, -ld), 0.0), 3.0) * (1.0 - smoothstep(0.0, R * 0.85, u)) * step(0.0, u);
    g += uInk * (fres * 0.25 + arc * 0.85 + spec + back2) + uG2 * gather * 0.22;

    // Outside the edge: a faint shadow below and a thin dark line all round. The glass lies on the picture like a
    // lens wiped across it; it does not float over it.
    float shade = (1.0 - smoothstep(-8.0, 18.0, d + gn.y * 6.0)) * 0.1;
    float line = smoothstep(-0.6, 0.6, d) * (1.0 - smoothstep(0.6, 2.2, d));
    vec3 out0 = col * (1.0 - shade - line * 0.45);
    col = mix(out0, g, inside);

    // The block cursor, in the cell under the pointer, while that cell is well inside the glass.
    if (uPtr.w > 0.5) {
      vec2 pc = floor(uPtr.xy / uCell);
      if (floor(p / uCell) == pc && field((pc + 0.5) * uCell) > 0.3) {
        vec2 f = fract(p / uCell);
        float block = step(0.08, f.x) * step(f.x, 0.84) * step(0.12, f.y) * step(f.y, 0.88);
        col = mix(col, uInk * 0.94, block);
      }
    }
  }

  // The shade behind the copy and under the header: soft-edged, it presses highlights down to the cap.
  vec2 cc = (uCopy.xy + uCopy.zw) * 0.5;
  vec2 ch = (uCopy.zw - uCopy.xy) * 0.5;
  vec2 cq = abs(p - cc) - ch;
  float cd = length(max(cq, 0.0)) + min(max(cq.x, cq.y), 0.0);
  float sh = 1.0 - smoothstep(0.0, uShade.z, cd);
  sh = max(sh, 1.0 - smoothstep(uShade.x, uShade.x + uShade.z * 0.6, p.y));
  vec3 lin = vec3(toLin(col.r), toLin(col.g), toLin(col.b));
  float Y = max(dot(lin, LUMA), 1e-6);
  float Yd = Y * (1.0 - 0.3 * sh);
  float Yc = uShade.y * (1.0 - exp(-Yd / uShade.y));
  lin *= mix(Y, Yc, sh) / Y;
  o = vec4(toSrgb(lin.r), toSrgb(lin.g), toSrgb(lin.b), 1.0);
}`;
