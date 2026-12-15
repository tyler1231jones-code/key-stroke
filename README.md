# KEYSTROKE website

A short sales site with one scroll-driven hero, real-time 3D on two pages,
four animated service demonstrations and one enquiry form. Built with Astro,
three.js, GSAP and Lenis, deployed to Cloudflare Workers as static assets.

The brief is `docs/build-brief.md`. `docs/revision-1.md` revised it, and
`docs/revision-2.md` revised that; the later file wins where they disagree.
Decisions, the copy awaiting approval and the open items are in `NOTES.md`.
The three audits are `AUDIT-motion.md`, `AUDIT-mobile.md` and `AUDIT-seo.md`.

## Run

Needs Node 22.12 or later.

```bash
npm install
git config core.hooksPath .githooks   # once per clone: the secret scan before every commit
npm run dev        # http://localhost:4321
```

The pre-commit hook (`.githooks/pre-commit`, from the Keystroke Build
Standard) runs `scripts/secret-scan.sh --staged` and blocks a commit that holds
a key, a token or a credential file. `sh scripts/secret-scan.sh --all` scans
every tracked file. A false positive is marked `secret-scan:allow` on its line
or listed in `.secretscanignore`, with a principal's approval and a reason;
never bypass the hook.

## Build and check

```bash
npm run build      # static site into dist/
npm run check      # copy, colour, price and figure rules, read from the built pages
npm run qa         # browser checks: measure, contrast, keyboard, load, 3D memory
npm run forms      # fills and sends every form with the keyboard alone. The forms
                   # are live, so this posts real enquiries: ask the principals first
npm run preview    # serve dist/ locally
```

`npm run check` fails on:

- a dollar figure on any page except `/savers`
- a banned word outside an approved copy bank line, an exclamation mark or an emoji
- `font-style: italic`, a radius above 6px, or a colour that is not a token.
  The demonstrations are the one exception: inside a demonstration's frame,
  colours and radii are `--demo-*` custom properties, and only those
- a keystroke figure that is not in a content file or computed from the ledger
- text written for the builder, not the customer: `TODO`, a demo label, the
  old "5 to 50 staff" limit, or an internal term (ledger, baseline, a unit,
  practice or case number) anywhere but the counting page
- a disabled control
- a crew card without the tag `AI agent`
- a page without `noindex` while demo mode is on
- in a blog post, a figure with no source beside it, or a sample block that
  does not say it is one; on any page, US spelling, or the name of a client
  kept in `clients/` (see "Blog")

It warns on any `TODO` left in `site.json`. Text inside `[data-artefact]` and
inside a demonstration's frame is skipped: both show invented sample data.

Other scripts:

| Script | Does |
|---|---|
| `npm run ready` | Says whether the content is fit to publish, and lists what is not (see "Go live") |
| `npm run og` | Makes the share image for every page into `public/og/` (see "Share images") |
| `npm run audit:motion -- --tag=after` | Scrolls every page under a slowed processor and records what moves, dead stretches, long frames and controls that do not respond |
| `npm run audit:mobile -- --tag=after` | Every page at 360, 390, 430 and 768 wide: sideways scroll, first screen, tap targets, text size, weight, speed |
| `npm run audit:seo -- --dir=dist` | Titles, descriptions, headings, canonical, share tags, structured data, links, sitemap and robots, read from the built files |
| `npm run lighthouse -- --tag=after` | Lighthouse on every page at its phone profile |
| `npm run audit:contrast` | Contrast of all text inside the four demonstrations, in both their states |
| `npm run tour -- --tag=after` | One contact sheet per page and size, top to bottom, in `shots/after/` |
| `npm run shots -- --route=quiz --size=phone` | Screenshots at chosen scroll positions (see the header of `tools/shots.mjs`) |
| `npm run stills` | Re-renders the no-WebGL still for the audit page in `public/stills/` |
| `npm run ledger` | Prints the totals the site computes from the ledger, for today or a given date |
| `npm run check:types` | `astro check` |
| `npm test` | The unit tests in `tests/` (the client forms endpoint; the one-box quiz: request limits, answer checks, the product allow-list, no prices on a result, the follow-up cap, the Worker handler). No network |
| `npm run quiz:eval -- --runs 3 --aud 1.52` | Sends eight test inputs through the one-box quiz's handler and the real Claude, and reports each answer, follow-ups, tokens and cost. Spends a little on the key in `.dev.vars` |
| `node tools/quiz-test.mjs` | Walks `/quiz` in Edge at desktop and phone size, by mouse, by keyboard and with JavaScript off, against `npx wrangler dev --local --port 8788` |
| `node tools/browsers.mjs` | Every main page in Chrome, Edge, Firefox and Safari's engine (WebKit), at desktop and phone size: errors, failed requests, fonts, sideways scroll, 3D. `--live` for the live site, `--browser=edge` for one. See `AUDIT-browsers.md` |
| `node tools/onboard-test.mjs` | Fills in every onboarding form in a browser, with Formspree and reCAPTCHA intercepted |
| `npm run blog:build -- --drafts` | Builds with the blog's drafts included, to read them before they are published (see "Blog") |
| `npm run blog:build -- --fixtures` | Builds with the test posts in `tools/fixtures/blog/` instead of the real ones |
| `node tools/blog-shots.mjs` | Pictures of `/blog`, two posts, `/about` and the blog's sections on the homepage and a service page, at desktop and phone size, in `shots/blog/`, with sideways scroll, line length, script errors and anything loaded from another site |
| `npm run social:save -- <posts.json>` | Saves social posts and their pictures into the site for the social grid (see "Social grid") |

The audit scripts write their measurements to `shots/audit/`, which git
ignores. All of them need `npm run build` first.

## Pages

| Route | Page |
|---|---|
| `/` | The homepage: hero, proof, four services each with a small looping demonstration, the audit in three steps, three cases (while any is published), the crew, Savers, the quiz band |
| `/services` | The four services |
| `/services/automation-and-ai-agents` | Automation and AI agents |
| `/services/reporting-and-dashboards` | Reporting and dashboards |
| `/services/websites-and-software` | Websites and software |
| `/services/branding-and-graphic-design` | Branding and graphic design |
| `/cases`, `/cases/[id]` | Every case as a card, and each case in full. Built only while a case is published; none is at present (see "Cases") |
| `/audit` | The Keystroke Audit (fixed price, quoted once scoped). Ends on the form, `/audit#book` |
| `/crew` | The five AI agents |
| `/savers` | Keystroke Savers: the retainer plans and website builds, with prices. Ends on the form, `/savers#enquire` |
| `/quiz` | One box: "What do you want to get done?", at most three follow-up questions, then the result. The form sits under the result |
| `/quiz/classic` | The nine-question quiz, kept for anyone who prefers it |
| `/contact` | The form. Every "Book a free consultation" button comes here |
| `/privacy` | The privacy policy, from `legal.json` |
| `/terms` | The website terms of use, from `legal.json` |
| `/security` | The security and build standard statement (KS-POL-05), from `legal.json` |
| `/ai` | The AI use policy (KS-POL-06), from `legal.json` |
| `/counting` | The counting method and the ledger. Linked from the footer |
| `/about` | The two principals, by name and role, with a line on each and their latest posts. Every post's byline links here |
| `/blog`, `/blog/[post]` | The blog (see "Blog"). Built only once a post is published |
| `/rss.xml` | The blog's feed, each post in full. Written only once a post is published |
| `/onboard`, `/onboard/[service]` | The client onboarding forms (see "Onboarding forms"). Not linked, not indexed, and not built until their Formspree id is set |

Old addresses redirect: the four `/practice/*` pages from the first build, and
the four short service addresses from revision 1 (`/services/automation` and
so on). Cloudflare reads `public/_redirects`; `astro.config.mjs` writes
fallback pages for any other host. `sitemap.xml` and `robots.txt` are written
at build time.

## Forms

One component, `src/components/EnquiryForm.astro`, is the form on `/contact`,
at the foot of `/audit` and `/savers`, and under the quiz result. The script
is `src/scripts/forms.ts`. Each form posts to Formspree with a reCAPTCHA v3
token.

### Set them up

All three values go in `src/content/site.json`, under `forms`:

```json
"forms": {
  "formspreeContactId": "TODO",
  "formspreeQuizId": "TODO",
  "recaptchaSiteKey": "TODO"
}
```

1. **Formspree.** Each form's address looks like
   `https://formspree.io/f/abcdwxyz`: the last part is the id. The live site
   uses one form for everything, so `formspreeContactId` and
   `formspreeQuizId` hold the same id. To send quiz results somewhere else,
   create a second form and put its id in `formspreeQuizId`.
2. **reCAPTCHA v3.** At google.com/recaptcha/admin, register a new site, type
   "Score based (v3)". Add the live domain to its list of domains. Google
   gives two keys:
   - the **site key** goes in `recaptchaSiteKey`. It is public.
   - the **secret key never goes in this project.** Paste it into each of the
     two Formspree forms, in the form's settings, under reCAPTCHA (use your
     own key). Formspree checks every submission against it.
3. `localhost` is not accepted by a reCAPTCHA key unless you add `localhost`
   to the key's domain list. To test the real round trip on your own machine,
   add it, or test on the deployed site.

The email address in `site.json` (`email`) is shown beside a form that fails
to send, so a visitor always has another way through.

### Development mode

While any of the three values is `TODO` the forms run in development mode: a
form checks its fields, prints the payload it would have sent to the browser
console (`[KEYSTROKE form: development mode]`), and shows the thank-you.
Nothing is sent anywhere and no Google script is loaded. `npm run deploy`
refuses to run in this mode. All three values are set now, so development
mode is off and `npm run forms` sends real enquiries.

### What a form sends

`name`, `email`, `phone`, `business`, `service` and `message`, plus:

| Field | Holds |
|---|---|
| `page` | The page the form was on, such as `/audit` |
| `plan` | The Savers plan the visitor asked about, when there is one |
| `quiz_answers`, `quiz_recommended`, `quiz_result` | On the quiz forms only. One-box quiz: what was typed and each follow-up answer, the products suggested with their reasons, and the summary. Classic quiz: the answers in words, the items recommended, and a link back to the result |
| `_subject` | The subject line of the email Formspree sends |
| `g-recaptcha-response` | The token, fetched at the moment of sending |
| `_gotcha` | The honeypot. People never see it |

The reCAPTCHA actions are `consultation`, `savers` and `quiz`, so the three
kinds of enquiry can be told apart in Google's console. The quizzes' calls to
the Worker have their own: `quiz_ask` for each turn of the one-box quiz and
`quiz_result` for the classic quiz. Google's script is
loaded only when a form comes near the viewport or takes focus. Its floating
badge is hidden, and the line Google asks for in that case sits under every
form.

## The quiz

`/quiz` is one box. The visitor types what they want done (up to 800
characters). If that is enough, the result comes straight back; if one more
detail would change which products we suggest, the page asks one follow-up
question with tap answers and an "Other" box, at most three times. The
result shows what to fix first and one to three products each with a reason,
labelled an AI suggestion. It shows no prices: every product on it says
"Quoted once scoped" (owner, 9 December 2026). The enquiry form under it is pre-filled from
the result and can be changed before it is sent. The nine-question quiz is
kept at `/quiz/classic`.

Each turn, the page sends what was typed, the earlier follow-up answers and a
reCAPTCHA v3 token to `POST /api/quiz`. The Worker (`src/quiz/handler.ts`):

1. accepts a JSON POST from this site's own pages only, no larger than 12 KB,
   with the page's own limits (800 characters, three follow-ups);
2. lets one visitor make 6 calls a minute across both quizzes (`QUIZ_LIMIT`
   in `wrangler.jsonc`; an IPv6 visitor counts by their /64);
3. checks the token with Google on every turn (action `quiz_ask`, score 0.5
   or more, this host);
4. asks Claude Haiku 5.5 (`claude-haiku-5-5`) to match the words to the
   product list in `src/content/catalogue.json`, answering in a fixed JSON
   shape (structured outputs). The model is never told a price. After the
   third follow-up it may only finish;
5. checks the answer (`src/quiz/ask.ts`): unknown product ids are dropped,
   lengths and values are enforced, no price, link or contact details may
   appear in the model's words, and a bad answer is asked for once more
   inside the same 15 seconds;
6. sends the page names and links from the catalogue, never from the model,
   and no price. The page sets every model string as text, never as HTML.

If anything fails, the page says so and offers the classic quiz, email and
the consultation form, keeping what was typed. The Worker's own log lines
hold result codes, timings and token counts only: never what was typed, a
token or an address. Cloudflare's request logs (`observability` in
`wrangler.jsonc`) separately keep each request's headers, which include the
visitor's address, for a few days; never the body.

The classic quiz sends its nine answers to `POST /api/quiz/classic`, which
asks Claude (`claude-opus-5-5`) for a read; if that fails the page shows the
result it works out itself by fixed rules (`src/lib/quiz.ts`).

Secrets, set by a person in the Cloudflare dashboard under the Worker's
Settings, Variables and Secrets, as secrets, never as plain variables and
never as `PUBLIC_` variables (Astro sends those to the browser). They are
never written in this project:

| Name | What |
| --- | --- |
| `ANTHROPIC_API_KEY` | A key made in a Claude Console workspace used only for this website, with a low monthly spend limit on that workspace |
| `RECAPTCHA_SECRET` | The reCAPTCHA v3 secret key, the same one given to Formspree |
| `ANTHROPIC_WORKSPACE_ID` | Optional. Only for a key that is not tied to one workspace |

`/api/health` on the live site says whether each is set (yes or no, never the
value). Errors are in the Worker's logs in the dashboard.

The rate limit counts per visitor address at each Cloudflare location, over
60 seconds; the Workers binding offers 10 or 60 seconds only. A longer
window, such as 10 calls in 10 minutes, needs a WAF rate limiting rule on
`/api/quiz`, which needs the Business plan. The workspace spend limit is the
backstop on cost.

To run the Worker on this machine: `npm run build`, then
`npx wrangler dev --local --port 8788` (launch config `worker`). Copy
`.dev.vars.example` to `.dev.vars` and fill it in; `.dev.vars` is not
committed. Google issues reCAPTCHA tokens only to a page on a domain listed
for the site key, so add `localhost` to the key's domains in the reCAPTCHA
console to try a real turn locally.

## Prices

Since 27 November 2026 there is one set of retainer plans. Keystroke Savers
is six monthly plans of hours, and the hours can be used on any service. Each
plan is named after a key: Tab (2 hours), Shift (5), Enter (10), Control
(20), Command (35) and Escape (50). The hourly rate falls as the hours rise:
$150 on Tab, then $5 less at each plan up, to $125 on Escape. Each plan
carries its monthly price and its rate (`monthly` and `rate` in
`products.json`; change both together). The three website
care plans are gone. Hosting and maintenance is its own cost: one $89 a month
covers both the website and the tool we host and manage; a client who hosts
it themselves does not pay it. The plans are in `products.json` (`savers`) and
hosting is in `prices.json` (`hosting`).

No price names GST. It does not apply, so nothing on the site says
"excluding GST" or "ex GST"; the price shown is the price paid. The website
terms say so once (`legal.json`, "Prices on the site"), in the words of the
policy pack.

The only published prices are these retainer plans, hosting and maintenance,
and the two website builds. They are on
`/savers`; the website builds' prices also show on `/products` and their
product cards. Every other product, and the Keystroke Audit, is quoted once
scoped, with no figure on the site. The published price list is
`src/content/prices.json`, which only `/savers` reads; its audits block
shows the initial audit as free and the Keystroke Audit as quoted. The free
part is the first conversation and a quick initial audit (`products.json`,
`audit.free`). `src/content/products.json` also has the older switch:

```json
"display": { "audit": false, "builds": false, "cases": false, "quiz": false, "savers": true }
```

Where a price is switched off, the page says `quoteLine` ("Every job is
quoted individually after a free consultation.") in its place. The prices
themselves are still in the file. To show one again, set its flag to `true`
and change `npm run check`, which fails on any dollar figure outside
`/savers`, apart from the website builds' prices on the products pages
(`tools/check.mjs`, the dollar rule).

## Products

`/products` lists every live product by practice; `/products/<slug>` is one
product in full. The single source is `src/content/catalogue.json`, the
product catalogue (it was `products.json` in the handoff pack; the site's own
`products.json` holds the quiz items and Savers). Nothing else holds product
text or prices. It was edited on 5 November 2026 (business sizes removed,
times as 07:00 AEST, Systems link-up's works-with line), so make the same
edits in the source catalogue, or a fresh copy of it will bring the old
wording back. Only products with `"live": true` appear; the others
get no page and stay out of the sitemap. `proof` and `standardPrice` are
never shown, and `price` only for the products in `PRICED`
(`src/lib/catalogue.ts`: the website builds). The rest say "Quoted once
scoped".

Each product has a looping animation drawn by `public/js/keystroke-anim.js`
(the handoff script, with the crew units and one time corrected; see its
header) into `<div data-ks="...">`, through
`src/components/ProductLoop.astro`. Pages that show loops load the script
once with `defer`. Its GIFs in `public/img/products/` are share images only.
Quiz results put a loop and a link beside each item that maps to a product
(`QUIZ_PRODUCT` in `src/lib/catalogue.ts`). On the products pages
`npm run check` allows the website builds' prices and no other; anywhere
else it allows prices only on `/savers`. `node tools/products-test.mjs` checks the showcase end to end.

## Onboarding forms

One form per service at `/onboard/<service>`: website build, website care,
automation, reporting, branding and the Keystroke Audit. `/onboard` lists
them with a "Copy link" button. You send a client the link; they work through
it step by step; Send emails every answer to us through Formspree. Nothing
else is involved: no database, no logins, no change to any email or DNS
setting. The brief is `docs/onboarding-brief.md`.

**Switching them on.** The pages are not built at all until
`forms.formspreeOnboardId` in `src/content/site.json` holds the id of the
Formspree form that receives them. Create a form called "Onboarding" in
Formspree, give it the same reCAPTCHA setting as the contact form (the same
secret key, in its settings), put its id in `site.json`, then build, check
and push. Uploads need a paid Formspree plan.

**Looking at them before that.** `npm run build:onboard` builds the site with
the forms included. They send nothing in this state: Send prints the
submission to the browser console and shows the thank-you.
`node tools/onboard-test.mjs` then fills in every form in a browser, checks
the show-and-hide rules, the password guard, uploads and resuming, and writes
what each email would contain to `shots/onboard/`.

**What we receive.** One email per form: the service and the client's
details; an access checklist (every "give us access" block and whether it is
done); one block per step with every answer; the agreement (name, position,
date, the time it was sent and the IP address, from `/api/stamp`); then the
files as links.

**Changing a form.** Each form is one file in `src/onboarding/templates/`.
Steps shared by several forms (you and your business, the current website,
the domain, email, Google, timing) are in `src/onboarding/shared.ts`. To
change a question, edit its `label` or `help` text. To add one:

1. Copy a field of the same kind from any template and paste it where it
   should appear.
2. Give it a new `id`: lower case, words joined by underscores, not used
   anywhere else in that form. Never rename an `id` once clients are using
   the form.
3. Set `type`: `text`, `longtext`, `email`, `tel`, `url`, `date`, `colour`,
   `choice` (one answer), `multi` (several), `tick`, `file`, `group`
   (repeatable, such as team members), `access` (how to give us access:
   never a password field) or `note` (text, not a question).
4. To show it only after a certain answer, add
   `showIf: { field: 'the_other_id', is: 'The answer' }` (use `has:` for a
   multiple choice).
5. Run `npm run build:onboard`. If anything in a template is wrong, the
   build stops and says which form and field, in words.

**Adding a form.** Copy the closest template in `src/onboarding/templates/`,
rename the file and its `id` (the `id` becomes the address), change the
steps, and add it to the list in `src/onboarding/index.ts`.

**Shared settings** are in `src/content/onboarding.json`: the address
clients add to their accounts (`accessEmail`), the privacy note, the file
limits (Formspree takes 10 files of 25 MB a submission) and the terms every
client accepts. Change `terms.version` whenever the terms change, so each
email records which version was accepted.

The forms carry `noindex` (in the page, and as an `X-Robots-Tag` header from
`public/_headers`), are left out of the sitemap, the menu and the share
images, and have a plain header and footer. `npm run check` allows the
dollar figure in the terms on these pages and nowhere else but `/savers`.

Every form refuses to send an answer that looks like a password, or a card
number (13 to 19 digits that pass the Luhn check), anywhere in it.

### Client forms

A form written for one client, with their details filled in, at
`/onboard/client/#<id>`. It works like a service form once open, but
nothing about the client is in the page or in git in plain text: the
repository is public.

- The form is a file in `clients/` (not in git), shaped like a template plus
  a few client fields (the `ClientForm` type in `src/onboarding/types.ts`):
  the client's name, a byline, `agreement: false` when they have already
  accepted a quote, and `value` / `items` to fill answers in.
- `npm run client:seal` checks it as the build checks templates, encrypts
  it (AES-256-GCM) into `src/onboarding/sealed/<id>.json`, and lists it in
  `src/onboarding/sealed/index.ts`. Only these sealed files go to git. It
  refuses a form that still says TODO, or has no passcode.
- The client opens the link and types the passcode we gave them. The Worker
  (`POST /api/client`) checks it and sends the form back; the page draws it
  (`src/onboarding/render.ts`, which writes the same markup as
  `ObField.astro`). A wrong passcode and an unknown link get the same
  answer, five tries a minute per address (an IPv6 address counts by its
  /64; `ONBOARD_LIMIT` in `wrangler.jsonc`), and nothing about the request is
  logged. The endpoint (`src/onboarding/endpoint.ts`) takes JSON only, from
  the site's own pages only, no larger than 1 KB, with the same request checks
  as the quiz (`src/lib/request.ts`).

**Adding one.**

1. `node tools/client-seal.mjs --new-id` prints a random id.
2. Copy an existing file in `clients/`, give it the new id and write it.
3. Add a passcode for it to `clients/passcodes.json`:
   `{"<id>": "<passcode>"}`, 12 characters or more. Several plain words are
   easy to read out on the phone.
4. `npm run client:seal`. The first run makes the sealing key,
   `clients/.key`. Keep a copy in the password manager: without it no form
   can be sealed again.
5. Look at it: `npm run build`, `npm run client:preview` (the Worker on this
   computer, at http://localhost:8787, using `clients/dev.env`), open
   `/onboard/client/#<id>`. `node tools/client-test.mjs` walks it at phone
   and desktop sizes with Formspree intercepted, and puts screenshots of
   every step and the email it would send in `shots/client/<id>/`.
6. A person puts the two values from `clients/cloudflare-secrets.txt` into
   the Cloudflare dashboard (Workers & Pages, key-stroke, Settings, Variables
   and Secrets, type Secret): `ONBOARD_KEY` and `ONBOARD_PASSCODES`. Then
   commit the sealed files and push. `/api/health` says whether both are set.
7. Send the client the link and, separately, the passcode.

A form is changed the same way: edit the file, seal, push. To retire one,
delete its file and seal again; its passcode stops working with the next
`ONBOARD_PASSCODES`.

## Service demonstrations

Each service page opens with an animated demonstration built from HTML, CSS
and SVG and driven by one GSAP timeline: no video and no WebGL. The homepage
cards show a compact, looping version of the same four.

| File | Is |
|---|---|
| `src/components/demos/Demo.astro` | The frame, the Before and After toggle, the replay button, the description for screen readers |
| `src/components/demos/WebDemo.astro`, `ReportDemo.astro`, `AutomationDemo.astro`, `BrandDemo.astro` | The four scenes |
| `src/scripts/demos.ts` | The four timelines, the controls, and the turn-taking on the homepage |
| `src/styles/demos.css` | Their styles. Every colour inside a frame is a `--demo-*` property |
| `src/content/demos.json` | The invented business names and sample text |

The businesses in the demonstrations are invented. Before changing a name in
`demos.json`, search for it and make sure no real business has it. With
reduced motion a demonstration shows its finished state and nothing plays.

## The homepage hero

Three things happen in the hero, in this order, and they are built to read as
one piece: the intro, the cursor wake, and the scroll sequence. The header
sits on the hero with no bar behind it.

### The header on the hero

At the top of the homepage the header has no ground and no rule: the hero's
ground carries on up behind it. The bar's ground and rule are a plate behind
its contents (`.bar::before` in `base.css`), and `html.bar-bare` slides the
plate away. The head script in `Base.astro` sets the class for the homepage
before first paint, and a small inline script after the hero in `index.astro`
keeps it up to date: bare while the hero's pin is still below the header,
plated as soon as the hero starts to pass under it. That is the end of the
scroll sequence on a desktop and the first scroll anywhere else. Without
script every page has its bar.

On a phone or a tablet the header's button is a small key (36px, inside a
48px tap area) so it has room above and below it in the bar. Narrower than
480px it reads "Free consultation"; its name for a screen reader is the full
label everywhere.

`node tools/hero-test.mjs` checks the header and the hero at a desktop, two
phones and a tablet both ways up, and writes pictures to `shots/hero/`.

### The intro

On the first visit to the homepage in a browser session, a pitch of about
three and a half seconds plays over the page before the hero
(`src/components/Pitch.astro`, styles in `home.css`). A keyboard types the
four things we do, by itself, while a counter keeps the tally of keystrokes
the visitor did not type. Then every key drops away but the K, and the K
travels to its place in the hero, where the page's own key takes over and the
headline rises in.

- The words are the first word of each service's name in `services.json`, and
  the counter's total is the number of letters in them. `npm run check` fails
  if the two disagree. Nothing in it is a client figure.
- It is plain HTML and CSS animations of transform and opacity, with every
  delay worked out at build time, so it starts with the first paint, waits for
  no script and keeps its timing while the page loads underneath. A small
  inline script does skip, the K's journey and the hand-over.
- "Skip intro", the Escape key, a click, or starting to scroll ends it at
  once. If its script never runs it removes itself after a few seconds.
- With reduced motion it is one still frame, held under two seconds.
- The head script in `Base.astro` decides whether it plays: the first visit
  in a session (`sessionStorage`), at the top of the page. Add `?intro` to
  the address to see it again. A browser driven by a program is not shown it
  unless the address asks, so the project's tools see the page itself.

`node tools/intro-test.mjs` checks all of this at desktop and phone sizes and
writes film strips to `shots/intro/`.

### The cursor wake

The hero is a keyboard seen from overhead, and it carries on under the
headline, in the dark. On a computer with a mouse, the pointer leaves a liquid
trail that shows it: the keys the trail passes light up, then go dark again. A
click sends one ring out, and so does the hero's greeting when the page
arrives (the worn key presses itself and the ring goes out behind the
headline, then fades and leaves the hero clean).

There are two of it, each on its own ground, both drawn by the same two small
shader passes in `src/wake/engine.ts`.

The hero's is one canvas straight after the 3D stage (`.wake` in
`base.css`), so it is above the hero's keys and below its copy. It draws
exactly the keys the 3D field left out to keep the copy on empty ground (the
scene publishes its layout on the bus as `bus.hero.grid`), on the same grid,
and keeps off every key that is really there. As the scroll sequence drops
the field's keys away this wake fades out with them, and the hero settles
with nothing moving in it.

The page's is a second canvas over the page and under the header
(`.wake-page`), for everything below the hero and for the other pages. It is
the same keyboard at under a third of the strength (`PAGE_GAIN` in the
engine: turn that one number to make it fainter or stronger), a trail and no
rings. It is not made until the pointer first moves somewhere it draws.

`src/scripts/wake.ts`, loaded on every page from `Base.astro`, fetches the
engine: on the homepage once the page has loaded and gone quiet, elsewhere at
the first mouse movement. Neither wake runs on a touch screen, with reduced
motion, on a light page (added light would not show) or on an onboarding
form; each hides and stops a few seconds after the mouse stops; and a
computer that cannot keep its frame rate loses it for that page. The hero's
own keys still answer the pointer (`src/three/scenes/hero.ts`): a key under
the mouse goes down, and a click or a tap sends a ring through the field.

`node tools/wake-test.mjs` checks all of this in a browser and writes pictures
to `shots/wake/`.

### The scroll sequence

Scrolling pulls the camera straight back from the worn key to the whole field,
the field is typed by nobody, its rows drop out, and the camera comes back in
to the one key left. The beats are in `HERO` in `src/scripts/bus.ts`.

It is for a desktop only: a window at least 960px wide and 700px tall, with a
mouse (the media query in `home.css` that makes the hero five screens long
and pins it). On a phone, a tablet and in a small window there is no sequence
and no extra scrolling. The hero is the copy, the worn key close up with the
keys around it fading into the ground at the edges of its band, and the
closing line. `home.ts` and `src/three/scenes/hero.ts` both ask the same
question (is the pin sticky?) so they cannot disagree.

There the key is part of the page. The 3D canvas is normally fixed over the
screen and redrawn as the page moves, which is always a frame behind a
phone's scrolling and shows as a shake. So where there is no sequence the
scene docks the canvas (`LiveScene.dock` in `src/three/stage.ts`): it is laid
in the document over the key's band, the browser scrolls it with the page,
and nothing is redrawn while it does. `home.css` gives the canvas
`position: absolute` from the first paint and the stage moves it into place
with `translate`, so docking it is not a layout shift (`npm run qa` measures
that; it must stay at 0).

The strip at the foot of the hero is how the sequence ends. Until there are
client figures in the ledger, its counter shows how many of the field's keys
are still up. The scene counts them as it draws (`bus.hero.onKeys`), so the
figure is always what is on the screen, wherever the scroll is stopped, and it
runs down to nothing as the rows go. Beside it is the line the sequence has
been making: "We don't sell transformation. We sell a smaller number than the
one you've got." When the ledger has real rows the client counter takes the
strip back, as before.

## Phones

Three tools walk the built site at phone size: `node tools/phone-walk.mjs`
(every page at 360 and 390 wide, measured for sideways scroll and for clipped
or squeezed text, and each page reached through the menu),
`node tools/phone-screens.mjs --routes=home,savers` (each screen as a thumb
scrolls it, side by side) and `node tools/phone-nav.mjs` (form jumps, section
links, the back button and the menu). Route names take no leading slash: Git
Bash rewrites one.

Two rules came out of the November 2026 audit. The phone menu stays open
until the next page has taken over, so the page underneath never flashes back
(`Nav.astro`). And a touch screen, or anything narrower than 900px, gets a
plain page change: the cross-fade between pages is for a desktop only
(`motion.css`).

## Blog

Decided by the owner on 28 November 2026 (the build brief had left a blog
out): one section at `/blog` for guides, news and notes from the work, written
by Tyler and Kieran. The plan is the Claude Doc "Blog, news and social plan".
Posts are Markdown files in this repository: no CMS, no third-party embeds, no
tracking, no cookie banner.

**What is built.** `/blog` shows every post, newest first, as cards in rows of three, nine to a page (`/blog`, then `/blog/2` and on), with a row of
filters by kind (Guides, News, Work notes) that runs in the page. Each post
has its kind, title and description, then its author (linked to `/about`),
the day it was published, the day it last changed and the reading time, the
post, a line to book a consultation or the audit, the service it is about,
and two posts to read next. Each post has `BlogPosting` structured data, a
share image from `npm run og`, an entry with its last change in the sitemap,
and its place in `llms.txt`, `llms-full.txt` (in full) and `/rss.xml`. The
helpers are in `src/lib/blog.ts`; the pages are `src/pages/blog/` and
`src/pages/[feed].xml.ts`; the styles are `src/styles/blog.css`.

Until a post is published there is no `/blog`, no feed and no link to either.
The footer links the blog from the first post; the main menu adds it at six
posts (`MENU_AT` in `src/lib/blog.ts`). The homepage shows the three newest
posts above the quiz band, and each service page the three newest about that
service, after its cases; both say nothing until there is a post to show.

**Writing a post.**

1. Copy `src/content/blog/_template.md` to a new file in the same folder. The
   file name is the address: `month-end-pack.md` is `/blog/month-end-pack`.
   Never rename a published post.
2. Fill in the front matter. The author is drawn at random between Tyler and
   Kieran when the topic is picked (the owner's rule, 28 November 2026), and
   the one drawn gives the input, so the byline stays true. The build stops,
   and says which field, if one is
   wrong: the title is 60 characters or fewer, the description 70 to 155,
   dates are written `2026-12-01`, the author is an id in `people.json`, the
   kind is `guides`, `news` or `work-notes`, the service an id in
   `services.json`, and `adds` is one sentence on what the post adds that the
   current top results lack.
3. Leave `draft: true` while it is being written. A draft shows in
   `npm run dev`, and in `npm run blog:build -- --drafts` followed by
   `npm run preview`, with "Draft. Not published." at the top and `noindex`.
   It never appears in an ordinary build.
4. To publish: set `draft: false`, then
   `npm run build && npm run og && npm run build && npm run check`, commit
   and push.
5. When the substance changes later, set `updated` to that day.

**A post's cover.** Optional, and every post should have one. Put the image in
`src/content/blog/covers/`, named after the post, and add two lines to the
front matter:

```yaml
cover: ./covers/month-end-pack.jpg
coverAlt: A worn numpad seen from directly above, the 0 key polished smooth.
```

The cover is shown full width under the title, whole on the post's card in
every list, and cut to 1200 by 630 as the post's share image (in place of the
one `npm run og` would draw). Astro makes the sizes each screen needs. The
build stops if a cover is smaller than 1200 by 630 or not that shape, or has
no `coverAlt`. The art itself:

- 2400 by 1260 (1200 by 630 is the least), JPG at about quality 85, under 1 MB.
- No words, logos or figures in the image: the title is set by the page, and
  words in a picture are not read out.
- Greys only, on a near-black ground (`base-000` or `base-900`); never
  `signal` or `live`. No people, faces or hands, and nothing that passes for a
  photograph of a real office or client. One object scene with a joke in it:
  the launch covers are a paper aeroplane chained to a rubber stamp, a cake
  made of report pages, and an hourglass running on keycaps. The owner chose
  these playful, studio-lit scenes over the design system's flat, square-on
  renders on 28 November 2026.
- Covers are made in the Keystroke Social Media project (Canva, Higgsfield)
  and saved here; nothing on a page loads them from anywhere else.

**How a post is laid out.** The post takes the left two thirds; the right
third holds the author (photo, name, role and a line) and "On this page", the
post's sections from its `##` headings, held in view as the post scrolls. On a
phone the author follows the post and the contents are left out. The first
paragraph is set larger as the lede; every `##` heading opens on a rule.

**Pictures inside a post.** Small visuals, written as HTML in the Markdown
with a blank line above and below. They span the post's column, wider than
the words, and nothing in them moves. A figure in one still needs its source
in the same element, as `npm run check` reads it.

```html
<p class="stat"><strong>52%</strong> <span class="stat-text">What the figure means, with its <a href="https://...">source</a>.</span></p>

<blockquote class="pull">
<p>A line from the post, or a short quotation.</p>
<cite>Who said it, <a href="https://...">where</a></cite>
</blockquote>

<div class="split">
<div>
<p class="split-h">One side</p>
<ul><li>A point</li></ul>
</div>
<div>
<p class="split-h">The other side</p>
<ul><li>A point</li></ul>
</div>
</div>

<ol class="flow">
<li><strong>A step</strong> What happens in it.</li>
<li class="flow-person"><strong>A person's step</strong> Outlined brighter.</li>
</ol>

<p class="bars"><span class="bars-h">What is compared</span><span class="bars-row" style="--v: 100%"><span>The larger</span><span class="bar-v">24.3 days</span></span><span class="bars-row" style="--v: 28%"><span>The smaller</span><span class="bar-v">6.9 days</span></span><span class="bars-src">From <a href="https://...">the source</a>.</span></p>

<p class="sum"><span class="term"><b>60</b> runs a week</span><span class="op">×</span><span class="term"><b>32</b> each</span><span class="op">=</span><span class="term"><b>1,920</b> a week</span><span class="sum-src">From <a href="/counting">the source</a>.</span></p>
```

A `split` with four boxes makes a two-by-two grid. Each `--v` in `bars` is that
row's share of the longest bar. Use two or three visuals in a post, not one a
section.

**Author photos.** Save a square-ish photo as
`src/assets/people/<id>.jpg` (or `.png`, `.webp`), named after the person's id
in `people.json`: `tyler.jpg`, `kieran.jpg`. It replaces the initial beside
every post they wrote and on `/about`, cropped square from the top. Nothing
else needs changing.

**What `npm run check` holds a post to.** Everything it holds a page to
(the banned words, no exclamation marks or emoji, no GST, no internal terms,
no prices off `/savers`), and also:

- Every figure (a percentage, a figure of 1,000 or more, or a number with a
  unit such as hours, days, staff or keystrokes) has its source in the same
  paragraph, list item or table: a link to where it comes from, or a
  footnote (`[^1]`, written out at the foot of the post). A figure already on
  the site, such as a case's, links to that page.
- Figures made up to show a method go inside `<div data-sample>` ... `</div>`,
  and the block says "Sample figures" in its first line. The template shows
  how.
- Australian spelling. This rule runs on every page, not only posts.
- No client's name, people or domain. The check reads them from `clients/`
  when that folder is on the computer (it is kept out of git, so the rule
  does not run in Cloudflare's build), and never prints them.
- Keep prices out of posts: the site's rule is that prices appear on
  `/savers` alone. A post links there.

The same rules for words, prices and clients run on `/rss.xml` and the
`llms` files. `npm run audit:seo -- --dir=dist` also checks that each post
has its `BlogPosting` data and `og:type` of `article`, and that each post is
in the sitemap, the feed and `llms.txt`.

**Trying the layout.** `npm run blog:build -- --fixtures` builds with the
three test posts in `tools/fixtures/blog/` (two with test covers) and the six
test social posts in `tools/fixtures/social.json` in place of the real ones,
then `node tools/blog-shots.mjs` takes pictures and
`npm run lighthouse -- --routes=home,blog,about` measures. Never push from that
build, and if `npm run og` was run on it, run an ordinary build and
`npm run og` again so the test posts' share images are replaced.

### Social grid

The latest posts on Instagram and TikTok (and Facebook or LinkedIn once they
are connected to Metricool) show as six still tiles under the list on `/blog`
and under the newest posts on the homepage: one row on a wide screen, three
or two across on smaller ones. Each tile is a picture saved into the site,
which network and the day it went out, and links to the post. Nothing loads
from Instagram or TikTok, and nothing moves. The grid shows only while its
newest post is less than 30 days old on the day the site is built, since an
old feed makes the business look quiet; the profiles in `social.json` are
linked under it and named as `sameAs` in the Organization data.

The posts are in `src/content/social.json`, their pictures in
`public/social/`. To add posts, list them in a file and save them:

```bash
npm run social:save -- new-posts.json
```

```json
[{ "network": "instagram", "url": "https://www.instagram.com/p/...",
   "date": "2026-12-02", "image": "<picture address or file>",
   "alt": "What the picture shows" }]
```

Each picture is cut square to 640 by 640 and saved as WebP, the newest six
posts are kept, and pictures no longer used are deleted. A weekly scheduled
task does this from Metricool (owner's decision, 15 Dec 2026): it takes the
newest published posts, builds and checks, and pushes to main only when the
change is limited to `src/content/social.json` and `public/social/`. A week
with no new post changes nothing. Its runbook is kept outside the repository,
in the operating folder (Socials/Website grid). The helper is `src/lib/social.ts`,
the tiles `src/components/SocialGrid.astro`.

## Legal pages

`/privacy`, `/terms`, `/security` and `/ai` are drawn by
`src/components/LegalDoc.astro` from one entry each in
`src/content/legal.json`. The principals write each policy as Markdown in the
policy pack's `Source` folder; `tools/legal-from-md.mjs` turns a source
into its entry, so the page says exactly what the source says:

```bash
node tools/legal-from-md.mjs "<policy source>.md" --doc=ai            # print the entry
node tools/legal-from-md.mjs "<policy source>.md" --doc=ai --check    # list how legal.json differs from the source
node tools/legal-from-md.mjs "<policy source>.md" --doc=ai --write    # write it into legal.json
```

The header of the script lists how each part of a source maps onto the entry.
In short: the first paragraph is the lede, `## 01 Heading` is a section,
paragraphs, `- ` lists (a numbered list becomes a plain one, in order) and
tables are its blocks, `**bold**` stays as
written, and an address `@key-stroke.com.au` becomes the general address in
`site.json`. The Effective date goes on the page; the Status, including
"draft", never does. The script refuses what the page cannot show or must
never publish (`###` clauses, callouts, `[[drafting notes]]`,
`[PLACEHOLDERS]`) and writes nothing until the source is fixed. It
reproduces the privacy policy and terms v1.4 and the security statement v1.0
exactly from their sources.

Where the text names a policy with its code, such as "Security and Build
Standard (KS-POL-05)" or "AI Use Policy (KS-POL-06)", the page links the name
to that policy's page. The words in `legal.json` stay as written.

After writing a new version: `npm run build && npm run check`, and for a new
page `npm run og` too (see "Share images").

## Share images

Each page has its own 1200 by 630 share image in `public/og/`, drawn from the
page's own title and description. After changing a title or a description, or
adding a page:

```bash
npm run build && npm run og && npm run build
```

## Search

- While `site.demo` is true every page carries `noindex`. `robots.txt` still
  allows crawling, because a crawler has to fetch a page to see that tag.
- Once `domain` is set in `site.json`, every page gets a canonical address,
  the sitemap lists absolute addresses, share images are absolute, and (with
  demo mode off) `robots.txt` names the sitemap.
- Structured data (JSON-LD) is built in `src/lib/seo.ts`: the organisation and
  the site on every page, the business on the homepage and `/contact`, one
  service per service page, the Savers plans as offers, the questions on each
  page that has them, and the trail of pages on every inner page. There is no
  review or rating data, and the mock cases are not marked up as real work.
- KEYSTROKE is based in Brisbane and serves all of Australia (decided 28
  November 2026). `location`, `region` and `serviceArea` in `site.json` go
  into the footer, `llms.txt` and the structured data: the business's address
  names the city and state only (no street), and the area served is always
  the country, so the city never narrows it. The homepage title and the four
  service descriptions name Brisbane for local searches.
- The questions and answers are in `src/content/faqs.json`. An answer of
  `"TODO"` keeps its question off the page and out of the structured data.
- `analyticsToken` in `site.json` is the Cloudflare Web Analytics token. No
  analytics script is loaded until it is set. It uses no cookies.
- `/llms.txt` and `/llms-full.txt` describe the site in plain Markdown for AI
  tools. They are written at build from the content files
  (`src/lib/llms.ts`), leave out anything still marked demo, and carry no
  prices. `npm run check` reads them too. See `AUDIT-ai-search.md`.

## Deploy to Cloudflare

The target is **Cloudflare Workers with static assets**, not Pages.
`wrangler.jsonc` points `assets.directory` at `dist/` and serves `404.html` for
unknown addresses. The one Worker script, `src/worker.ts`, answers `/api/*`
(see "The quiz") and `/media/*`, where it answers Range requests
itself: Cloudflare's static assets ignore them, and Safari will not play a
video without them (`docs/ab-homepage.md`, "Serving the video").

**The live site deploys itself.** The Worker `key-stroke` is connected to the
GitHub repository `tyler1231jones-code/key-stroke`. Every push to `main`
starts a Cloudflare build (`npm run build`, then `npx wrangler deploy`) and
the site at key-stroke.com.au updates in about a minute. That build does not
run `npm run ready`, so nothing stops demo content going live; run
`npm run build && npm run check` before pushing.

`npm run deploy` (ready check, build, check, then `wrangler deploy`) is for a
deploy from this computer instead. It needs `npx wrangler login` first, done
by a person in their own browser, and it refuses while any demo content
remains.

Runtime secrets live in the Cloudflare dashboard, under the Worker's
Settings, Variables and Secrets (not the Builds section). `wrangler.jsonc`
has `keep_vars: true`, so a deploy never clears them. Never copy a secret
into `wrangler.jsonc`.

### What stays out of git

The repository is public. `.gitignore` keeps these on this computer only:

- the business plan and design system PDFs (`docs/` and the top folder), and
  every other `*.pdf`, `*.docx` and `*.zip`
- `HANDOVER.md`, which describes unpublished pricing terms
- `src/content/signatures.json` and the `signatures/` folder, which hold
  personal phone numbers. Copy `src/content/signatures.example.json` to
  `signatures.json` and fill it in to run `npm run signatures`.
- `clients/`: client forms in plain text, their passcodes and the sealing
  key. Only the sealed copies in `src/onboarding/sealed/` are committed.

A fresh clone therefore has no PDFs in `docs/`. Copy them in from the
principals before starting work that needs them.

### Go live

Every case, figure, crew total and estimate on the site is **mock**. The
pages do not say so, so `npm run deploy` refuses to publish until the mock
content is gone. It stops, and lists what is left, while any of these is true:

- `site.json` has `"demo": true`
- any record in any content file has `"demo": true`
- `email` or `domain` in `site.json` is still `TODO`
- any of the three `forms` values in `site.json` is still `TODO`

Run `npm run ready` at any time to see the same list without deploying.

To go live:

1. Set `email`, `domain` and the three `forms` values in
   `src/content/site.json` (see "Forms").
2. Replace each mock record with a real one and set its `"demo"` to `false`:
   cases, ledger rows, crew agents, the quiz items and estimates in
   `products.json`, and the sample report.
3. Answer the questions in `faqs.json` that are marked `"TODO"`, or delete
   them. Set `location`, `serviceArea`, `yearsExperience` and
   `analyticsToken` if you want them shown.
4. Set `"demo": false` in `site.json`. Any record still marked demo then
   drops off the site and out of every sum.
5. `npm run ready` to confirm nothing demo is left, then
   `npm run build && npm run og && npm run build && npm run check`, commit,
   and push to `main`. The domain is already attached to the Worker.

`domain` has to be known before the first deploy, because canonical addresses
and the sitemap are built from it.

## Content

Everything the site states lives in `src/content/*.json`. No figure, case,
agent, price, question or product is written into a template.

| File | Holds |
|---|---|
| `site.json` | Demo switch, tagline, description, origin line, years of experience, location, service area, contact email, domain, the three form values, the analytics token, the three featured cases, logotype, time zone |
| `services.json` | The four services: name, address, page title and description, one line, what it is, and the list of products with one line each |
| `cases.json` | The twelve cases, all marked demo and so off the site (see "Cases"). `service` files a case under a service; `summary` is the one sentence on its card |
| `ledger.json` | One row per cleared task. Every counter is computed from this |
| `crew.json` | The five AI agents: name, role, character, schedule |
| `products.json` | The price switch and the quote line, the audit and its three steps, the build ranges, the quiz items, the estimate bands, Keystroke Savers |
| `prices.json` | The published price list, read by `/savers` only |
| `legal.json` | The privacy policy, the website terms of use, the security and build standard statement and the AI use policy (see "Legal pages") |
| `onboarding.json` | Settings shared by the onboarding forms: the access address, the privacy note, file limits, the terms clients accept |
| `signatures.example.json` | The shape of `signatures.json` (kept out of git), which `npm run signatures` reads |
| `faqs.json` | The questions and answers on `/audit`, `/savers` and the four service pages |
| `demos.json` | The invented businesses and sample text in the four demonstrations |
| `shiftReport.json` | The sample report on the audit page |
| `quiz.json` | The nine questions, the rules, the read templates and the five closing lines |
| `artefacts.json` | Invented sample rows for the illustration on each case page |
| `people.json` | The two principals: name, role, a line each, and the services each knows (their `knowsAbout` in the search data). The blog's authors and the About page |
| `blog/*.md` | The blog's posts, one Markdown file each (see "Blog"); their covers in `blog/covers/` |
| `social.json` | The latest social posts for the social grid, and the profiles it links to (see "Social grid") |

### Cases

On 15 December 2026 all twelve cases in `cases.json` were marked
`"demo": true` and so taken off the live site: they were shown as real client
work, and there is no record that they are. They stay in the file. With no
case published, `/cases` and `/cases/[id]` are not built (the addresses give
the 404), and the menu, the footer, the homepage, the service pages, the quiz,
the sitemap and the `llms` files leave out every link to them and every
section that shows one. A case that is real, with the client's written
agreement or material that is ours to show, comes back by setting its
`"demo"` to `false`; then the pages and links return by themselves. Run
`npm run build && npm run og && npm run build` so it gets its share image.

### Replace mock rows

- **A case**: add or edit an entry in `cases.json`. Give it a `service`
  (`automation`, `reporting`, `web-software` or `brand-design`) and a
  one-sentence `summary`. Add its sample rows to `artefacts.json` under the
  case id.
- **The featured three** on the homepage are named in `site.json`,
  `featuredCases`. Keep them from different services.
- **A ledger row**: add it to `ledger.json` with its `caseId` and `crewUnit`.
  `confirmed` is four weeks after `goLive`. Set `stopped` to a date when a
  client stops using the process. Run `npm run ledger` to see the totals.
- **A crew agent**: edit `crew.json`. `runDays` uses 0 for Sunday. The running
  mark shows only for an agent that is not demo, inside its window, in the
  site time zone. `src/lib/crew.ts` has the one function, `isRunning`, that
  decides it; point it at a real status source there.
- **A product on a service page**: edit `products` in `services.json`. Each
  is a name and one line.
- **Quiz items and copy**: `products.json` (`items`, `estimates`) and
  `quiz.json`. The rules are data; `src/lib/quiz.ts` only evaluates them.

The counting maths is in `src/lib/ledger.ts` and nowhere else.

## Crew avatars

The five avatars are SVG files in `src/assets/crew/`, named by the agent's
name in lower case (`tilly.svg`, `ivy.svg`, `paige.svg`, `drew.svg`,
`link.svg`). They are inlined, so they take the site's colour tokens. The
two shapes with `class="eye"` blink.

To use supplied artwork, put a file with the same name in that folder (svg,
png, jpg, webp or avif) and delete the drawn one. `src/components/Avatar.astro`
is the only place that loads them.

Whatever the artwork, the crew must never read as human staff: no photographs
and no photorealistic faces. Every crew card carries the tag `AI agent`, and
`npm run check` fails if one does not.

## Swap the logotype

The logotype sits behind one component, `src/components/Logotype.astro`, in
two variants: `lockup` and `mark`. It currently draws the Drum direction.
To replace it, redraw those two variants in that file and update
`public/favicon.svg` (a file cannot inherit colour, so its ink is baked in),
then run `npm run og` so the share images and `public/og/logo.png` follow.

## Licensed fonts

The site renders on the open fallbacks (Oswald, Archivo, IBM Plex Mono),
self-hosted through `@fontsource`. When Knockout, Söhne and Söhne Mono are
licensed:

1. Put the `.woff2` files in `public/fonts/`.
2. Check the file names in `src/styles/licensed-fonts.css`.
3. Import that file in `src/layouts/Base.astro`, above `tokens.css`, and
   point the three `<link rel="preload">` tags at the new files.

The token block already lists the licensed families first, so nothing else
changes. The key legend in the 3D scene reads the same stacks.

## How it is put together

```
src/
  content/      all copy that is data, and every figure
  assets/crew/  the five avatars
  lib/          ledger maths, demo mode, quiz rules, crew schedule, structured data
  layouts/      Base.astro: head, share tags, header, closing band, footer, the one canvas
  components/   form, questions, counter, cards, report, artefact, logotype, demos/
  pages/        the pages, plus sitemap.xml and robots.txt
  styles/       tokens.css (from the design system), motion.css, base, parts, home, pages, demos
  scripts/      hero choreography, forms, demonstrations, reveals and rolling figures, quiz
  three/        stage.ts (scene manager), still.ts, objects/, scenes/ (hero, audit)
tools/          check, predeploy, qa, forms, the three audits, lighthouse, og, tour, shots, stills, ledger
public/         favicon, og/, stills/, _headers, _redirects
```

- **First paint does not wait for 3D.** HTML, CSS and fonts come first.
  three.js is a separate chunk. On a desktop it loads when the browser is
  idle. On a phone it loads at the first touch or scroll, or after 3.5
  seconds, whichever is first. Until the canvas is ready the hero shows a
  token-drawn SVG key in the same place.
- **One large set piece.** The homepage hero is driven by scroll: cameras and
  objects follow it directly, and mechanisms (a digit rolling, a key being
  struck) fire at a scroll position and undo on the way back up. The audit
  page has one smaller scroll moment in its hero.
- **One motion system.** `src/styles/motion.css` holds the three durations,
  the two easings and the standard arrivals. Everything below a page's first
  screen uses it: blocks rise in once as they are reached and figures roll
  into place once (`src/scripts/site.ts`). Moving between pages is the
  browser's own cross-fade, with the header held still.
- **One canvas, one clock.** `src/three/stage.ts` keeps one renderer behind
  the document. Scenes are built as they come near and disposed as they leave.
- **Phones.** A slim bar with the consultation button sits at the foot of the
  screen once the first screen has scrolled past. It goes away while a form
  or the footer is on screen.
- **Fallbacks.** With reduced motion nothing animates: every page renders in
  its resting state, each scene is drawn once into its slot, and each
  demonstration shows its finished state. Without WebGL the slots show
  stills. Without JavaScript every page still reads in full, apart from the
  quiz and the sending of a form.

Offline renders are not used. `tools/blender/README.md` says how one would be
made.

## Licences

GSAP is under GreenSock's standard licence (no charge, commercial use
allowed): https://gsap.com/standard-license. three, Lenis, Astro and the
fonts are MIT or OFL. Third-party skills in `.claude/skills/` are listed in
`docs/THIRD-PARTY.md`.
