# The homepage hero: liquid glass over keyboard footage (version B of the homepage test)

**Status: the test is over. On 16 December 2026, the day it went live, Tyler and Kieran chose version B
without waiting for a result, and it became the one homepage.** Version A (the intro, the 3D K keyboard
and its scroll sequence), the random split (`html[data-ab]`, `sessionStorage` `ks-ab`, `?ab=`), the
`homepage_version` field on the enquiry forms, `tools/ab-test.mjs`, `tools/hero-test.mjs` and
`tools/intro-test.mjs` were taken out the same day. Privacy Policy v1.8 dropped the wording the test
needed. Everything below "The footage" still describes the hero as it is; the sections before it are
kept as the record of the test.


Branch `homepage-ab`, merged into main and deployed on 16 December 2026, with the one-box quiz.
Tyler's decisions (14 December 2026):

| Question | Decision |
| --- | --- |
| Footage | AI video from Higgsfield, keyboard close-up, cost shown and approved before generating |
| Glass look | Extreme, in the greys: heavy refraction, magnification, bright edges, liquid motion; no colour |
| Split | Per tab, no cookie: the page picks A or B on a visitor's first homepage view and the tab remembers it (`sessionStorage`); forms carry which version was seen |
| Phones and tablets | Lighter version: same look, no added scroll length, a still image when reduced motion is asked for |
| Direction (revised the same day) | The clean keyboard video at rest; where the pointer moves, a liquid glass trail reveals a keystroke-themed distortion (keycap mosaic, the footage as type, a slice tear, a terminal cursor). All greys |

Version A is the homepage as it is: the intro (`Pitch`), the K keyboard hero and its scroll sequence.
Version B replaces the hero. Everything below the hero is the same on both, and B uses the same
headline, sentence and two buttons as A. B is more than a new picture, though: it also has no intro,
no pinned scroll sequence (the desktop page is about 3,850 px shorter), no XL counter and no "We don't
sell transformation" line. So a difference between A and B says which hero works better as a whole;
it cannot say whether the glass, or the faster way in, made it.

## The contract between the parts (while the test ran)

- `<html data-ab="a">` or `<html data-ab="b">` is set on the homepage by the head script in
  `src/layouts/Base.astro`, before first paint. With no script it is absent, and the page is A.
- The choice is kept in `sessionStorage` under `ks-ab` (`"a"` or `"b"`). `?ab=a` or `?ab=b` in the
  address forces a version and stores it. A browser driven by a program (`navigator.webdriver`) gets A
  unless it asks with `?ab=b`, so the project's existing tools keep seeing A.
- Version B does not play the intro.
- CSS: `html[data-ab="b"] #hero { display: none }` and `#hero-b` is shown only under `html[data-ab="b"]`.
- Version B's hero is `<section id="hero-b">` with its own class names (prefix `hb-`), so no script
  written for A's hero touches it, and the 3D boot (`src/three/boot.ts`) does not start the hero
  scene under B. The homepage has no other 3D scene, so under B three.js is not downloaded at all
  (`src/scripts/stage.ts`).
- Every form carries a hidden field `homepage_version`: `a`, `b`, or `none` (the tab never saw the
  homepage). It is filled from `ks-ab` at the moment the form is sent.
- Footage: `/media/hero-b/keys-1080.mp4` (desktop), `/media/hero-b/keys-720.mp4` (phones and
  tablets), `/media/hero-b/keys-poster.webp` and `/media/hero-b/keys-poster.jpg` (first frame).
  See "The footage" below.

## How to read the result (never used: the test ended the day it began)

With a 50/50 random split the two versions get the same number of visitors on average, so the
comparison is enquiries carrying `homepage_version=a` against those carrying `b` over the same weeks.
Enquiries marked `none` (the tab never saw the homepage), phone calls and emails are outside the test.
Leave out enquiries from the team's own tabs, and don't use `?ab=` links outside the team.

Small numbers can't tell small differences apart. To be 80% sure of seeing a real difference (5%
two-sided test), the test needs about this many enquiries per version:

| If B really gets | Enquiries needed per version |
| --- | --- |
| twice as many as A | about 35 |
| 50% more | about 95 |
| 25% more | about 315 |

The decision rule, fixed before it starts [DECIDE: Tyler to confirm]: run for 12 weeks, or until
there are 100 marked enquiries in total, whichever comes first. Then count B's share:

| Marked enquiries in total | B is the winner if it has at least | A is the winner if B has at most |
| --- | --- | --- |
| 40 | 27 | 13 |
| 60 | 39 | 21 |
| 100 | 61 | 39 |
| 150 | 88 | 62 |
| 200 | 115 | 85 |

Anything in between means no real difference was found. Keep the version that is cheaper to keep and
easier to change.

Not counted yet: how many visitors saw each version. Without it nobody can check the split really is
even, or notice if one version is broken in some browser. Options are in the final report to Tyler;
until one is chosen, a version that is silently failing would show only as fewer enquiries.

## Privacy Policy wording

v1.8, effective 16 December 2026, took the test's wording out again: the cookies and browser storage
paragraph now names one item (the quiz result), and the enquiry row no longer mentions a homepage
version. What v1.7 said while the test ran:


The test stores which version a tab was shown (`ks-ab`), and the enquiry forms now send it. The
Privacy Policy says so from v1.7, effective 16 December 2026, which went live with the test and
the one-box quiz:

- **Cookies and browser storage**, replacing the sentence that begins "Your browser keeps two small
  items": "Your browser keeps three small items until you close the tab: which of two homepage designs
  it was shown (we are comparing them, and each tab is given one at random), whether the homepage
  opening animation has played, and the quiz result it has just shown you, with what you typed to get
  it. "Start again" clears the quiz result and what you typed."
- **What we collect**, in the row for someone who sends an enquiry form, added: "Which of our two
  homepage designs you were shown, if you saw the homepage, so we can compare them."

Made through the policy pack's own change procedure: Markdown sources first, then the version
and effective date, the archive and the knowledge base. `tools/legal-from-md.mjs` wrote it into
`src/content/legal.json`.

## The footage

AI-generated on Tyler's Higgsfield account on 14 December 2026, about 180 credits:

- the still: GPT Image 2.6, one of four (a close-up of a dark keyboard with blank keys);
- the clip: Seedance 2.5, 8 s, made to start and end on that still, chosen from two 480p drafts and
  rendered at 1080p.

`tools/hero-b-encode.mjs` turns it into the files in `public/media/hero-b/`. It fades the clip's
last second into its first so the loop has no jump (the camera drifts a little over the 8 s), makes
it grey, drops the sound and keeps it under budget: `keys-1080.mp4` 826 KB for desktop and
`keys-720.mp4` 359 KB for phones, 7 s at 24 fps, with two posters. The distorted copy the hover
reveals is drawn from the same video in the shader, so there is no second file. The source
clip and the drafts are kept out of git in `renders/hero-b/`. Before going live, check that
Higgsfield's terms allow commercial use of the output on Tyler's plan.

## How it is built

The hero is `<section id="hero-b">` in `src/pages/index.astro`, styled by
`src/styles/home-b.css` (every class starts `hb-`). It holds the same copy version A had. Its headline
is the page's one `h1` (while the test ran it was a `<p role="heading" aria-level="1">`, because
version A's `h1` was still in the page, hidden).

- **Footage.** One clip: `public/media/hero-b/keys-1080.mp4` (desktop) and `keys-720.mp4` (phones
  and tablets), silent, looping, greyscale, with `keys-poster.webp` and `keys-poster.jpg`. Nothing
  else is fetched: the layer the hover reveals is drawn from the same video in the shader, not from
  a second file. To replace the clip, run `node tools/hero-b-encode.mjs path/to/clip.mp4`
  (optionally `--start 2 --seconds 8`): it crops to 16:9, drops the colour and the sound, keeps the
  clip's frame rate, raises the quality setting until each file is under budget (2.5 MB and 1.2 MB)
  and makes the posters. `--placeholder` draws a stand-in clip instead. It needs ffmpeg
  (`npm install --no-save ffmpeg-static`).
- **The effect, and what it draws on.** Two pictures stacked, the one behind uncovered by a mask that
  follows the pointer, as the owner asked: the clean footage in front, and behind it a duplicate of
  the same footage, the same frame with the same keys in the same places, distorted. Three
  references, all from Codrops:
  - Cullen Webber, "Building a Dual-Scene Fluid X-Ray Reveal Effect in Three.js" (March 2026),
    <https://tympanus.net/codrops/2026/03/23/building-a-dual-scene-fluid-x-ray-reveal-effect-in-three-js/>:
    the same subject rendered twice from one camera, and a cursor trail run through a ping-pong
    simulation that spreads and fades, used as the mask that mixes the two. B's trail works the same
    way; its second picture is the same frame, read again, instead of a second scene.
  - Manoela Ilic, "CSS Glitch Effect" (December 2017),
    <https://tympanus.net/codrops/2017/12/21/css-glitch-effect/>: a glitch built from stacked copies
    of one image, with slices of the copies shifted sideways at stepped, irregular times. B's slice
    tears and block shifts are that idea, done per pixel in the shader and chosen again twelve times
    a second.
  - Tomoyuki Nakata, "Building a Mouse-Following Square Lens Effect with Three.js and GLSL" (August
    2026),
    <https://tympanus.net/codrops/2026/08/25/building-a-mouse-following-square-lens-effect-with-three-js-and-glsl/>:
    a grey copy of an image under the full one, the full one shown only inside a square that follows
    the pointer, bulged like a lens with its channels split along the bend. B keeps its own lens at
    the glass's rim and does the split in greys: a light ghost to one side and a dark ghost to the
    other.
- **At rest.** `src/glass/boot.ts` runs only when `data-ab="b"`, after the first paint, and imports
  `src/glass/hero.ts` (29 KB, 11.6 KB gzipped, raw WebGL2, no library; shaders in
  `src/glass/shaders.ts`). At rest it draws the footage as it is, lightly graded into the site's
  greys, and nothing else: only when the footage has a new frame (24 a second), and never more than
  60 frames a second whatever the display's rate. The video is not fetched until it is asked to
  play, which is only on screen.
- **The trail.** The pointer paints into a small texture (a quarter of the canvas each way, a third on
  a phone or tablet) that runs at 60 steps a second: the brush is laid along the whole path since the
  last step, so a fast stroke leaves no gaps; the trail flows on a little in the direction it was
  drawn, spreads a little, and drains away about a second after the pointer has passed. The trail is
  liquid glass over the duplicate. Inside it the shader reads the footage's current frame a second
  time, at the same place, and corrupts it, in greys only:
  - blocks (56x28 px on a desktop, 48x24 on a tablet, 40x20 on a phone): about two in five are
    shoved sideways by up to 0.6 of a block, and a little up or down;
  - half-size blocks, about one in eight, shown as coarse pixels (each square reads one point);
  - slices torn sideways: a few 16 px slices by up to 0.8 of a block, and a scatter of 4 px ones;
  - a channel split in greys: a light ghost to one side and a dark ghost to the other, 8 px apart
    on a desktop (5 on a phone);
  - harder contrast around the footage's own middle grey, then stepped into seven greys, so the
    reveal is no lighter overall than the footage around it;
  - scanlines: every third row of the screen's pixels 30% darker;
  - a faint Keystroke touch: in about three in ten of the torn 16 px slices, KEYSTROKE is typed along
    the slice in the data font, one word in every three words' length, with some letters dropped.
  All of it is chosen again twelve times a second, so the reveal flickers like a bad signal while the
  keys stay where they are. At its edge the glass is a lens: it bends the picture by its slope (no
  colour), wipes from the footage to the duplicate across its rim, and catches a bright rim, a
  highlight that moves with the pointer and a thin dark line outside, with only a faint shadow, so
  it lies on the picture rather than floating over it. Where the trail is fresh, thin slices also
  tear with the pointer's speed. A block cursor blinks under the pointer, solid while it moves.
  Moving the mouse while the hero is off screen lays nothing when it comes back.
- **Keystrokes and the demonstration.** A click or a tap on empty space sends a ring of the same glass
  out from the point, revealing the duplicate as it spreads. Once the copy has arrived (about 1.5 s
  after the first paint), a ghost pointer draws one short stroke over the keyboard, away from the
  copy (the load sweep). It is skipped once the visitor moves the pointer more than a few pixels; a
  pointer event that has not moved (Edge sends one at load under a resting cursor) does not count.
  On a touch screen a drag paints (the listeners are passive, so the page always scrolls), and after
  8 seconds without a touch a small slow stroke draws itself, three times at most in a page view.
- **Pause motion.** A button in the hero, after the two buttons in the tab order (bottom right on a
  wide screen, top right on a narrow one), stops the footage, the demonstration and the strokes that
  draw themselves (WCAG 2.2.2). Its label stays "Pause motion" and `aria-pressed="true"` means paused;
  its square fills. The visitor's own strokes and keystrokes still draw while paused. The choice is
  kept in memory for the page view only, so nothing is stored. It is not shown with reduced motion,
  where nothing moves.
- **Legibility.** The trail and the rings are drained across the band of the copy's rows (from the
  screen's left edge to the copy's right, on a narrow screen to both edges) and under the header as
  they are laid, so the type is never crossed and no stub of a stroke is left beside it. A soft shade
  behind the copy and under the header presses the footage's highlights down towards a linear
  luminance of 0.10, so the text holds 5.8:1 or better whatever the footage or the trail does.
- **Fallbacks.** Reduced motion: no video, no trail and no demonstration; the poster, drawn once. Data
  Saver on, or a connection reported as 3G or slower: no video, the poster with the glass live over
  it, revealing the poster's own corrupted duplicate. Autoplay refused (iOS in Low Power Mode): the
  poster stays, the glass works over it, and the footage is tried again at the visitor's next touch
  or click. No WebGL2: the poster and the video with a soft CSS shade behind the copy. The context
  lost: the same, and the glass comes back if the context is restored. Off screen or in a hidden tab,
  nothing is drawn and the video pauses. If the device cannot keep up while the trail is drawn, the
  canvas drops its pixel ratio.
- **Serving the video.** Safari (iPhone, iPad, Mac) plays a video only from a server that answers a
  Range request with a 206 and just the bytes asked for. Cloudflare's static assets do not: they send
  the whole file with a 200, on Cloudflare and in `wrangler dev`. So `wrangler.jsonc` runs the Worker
  first for `/media/*`, and `src/worker.ts` (`media()`) cuts the range out of the file. Without it,
  Safari would show B's poster and never the footage. After a deploy, check with
  `curl.exe -s -D - -o NUL -r 0-1 https://key-stroke.com.au/media/hero-b/keys-720.mp4`: it should say
  `206`, `content-range: bytes 0-1/367770` and `content-length: 2`.
- **Test.** `node tools/hero-b-test.mjs` (`npm run hero-b`; add `--no-fps` to skip the 15-second
  headed frame-rate run). First the files: `public/media/hero-b/` holds the two videos and the two
  posters and nothing else. Then both versions in Edge at desktop and phone sizes. It reads the trail
  through `window.__hb` (and counts frames on the canvas), which the hero sets up only in a browser
  driven by a program: nothing at rest, the demonstration under a resting pointer and skipped for a
  moving one, a stroke that drains within 2 seconds, a stroke across the copy that leaves the copy's
  rows clear to the screen's edge, a keystroke ring, no stroke after the mouse moved off screen, a
  touch drag that paints and still scrolls the page, the untouched strokes on a phone (three at most),
  the pause button (tab order, focus, contrast, footage and strokes), and no more than 60 frames a
  second. The reveal: with the footage paused, the same strip of the keyboard is shot at rest, inside
  a stroke, and at rest on a frame half a loop away. In 14 px blocks (12 on a phone), the picture
  under the glass follows its own frame at that place at 0.90 on a desktop and 0.97 on a phone,
  against 0.70 and 0.55 for the other frame (the two clean frames follow each other at 0.82 and
  0.61, so the reveal is nearer its frame than another frame of the footage is); pixel by pixel it
  follows it at 0.78 and 0.92, where the footage at rest follows itself at 1.00, so it is distorted
  rather than copied. It also checks Data Saver and a refused autoplay over the poster, the context
  loss (the video as it is shows the frame the canvas drew, 0.95), measures contrast from the pixels
  while strokes cross the copy, checks each fallback, checks that a plain visit (a program's as much
  as a person's) gets the glass, one `h1` and nothing in session storage, and saves screenshots in `shots/hero-b/`, with a close crop of the glass's edge
  (`desktop-reveal-edge.png`, `phone-reveal-edge.png`).
