# Security audit: 2026-12-09, quiz one box

Procedure: Keystroke Build Standard, `agents/SELF_AUDIT.md`. No credentials or
visitor data in this file.

- **Client / project / tier:** Keystroke's own website (key-stroke.com.au).
  Tier 2: a public lead form, and visitor free text sent to a third-party AI
  model. The project has no `docs/PROJECT_PROFILE.md`; the tier is assumed.
- **Scope:** the uncommitted working tree on branch `quiz-one-box` against
  `main` (e4b103f): `POST /api/quiz` rewritten as the one-box quiz
  (`src/quiz/`), the page and script (`src/pages/quiz.astro`,
  `src/scripts/ask.ts`), the classic quiz moved to `/quiz/classic` and
  `/api/quiz/classic`, `wrangler.jsonc` rate limit, `.gitignore`,
  `.dev.vars.example`. Added after Tyler's decisions the same day: the client
  forms endpoint `POST /api/client` (audited and moved to
  `src/onboarding/endpoint.ts`), the shared request checks
  (`src/lib/request.ts`), Privacy Policy and Website Terms v1.5
  (`src/content/legal.json`), no prices on a quiz result, and the Build
  Standard pre-commit secret scan. Nothing outside the repository was changed
  (no dashboard, DNS or secret changes).
- **Audited by:** the session that built it.
- **Independent review by:** two fresh subagents, given the code and the
  requirements, not the author's reasoning. The first was briefed with the
  Build Standard's `.claude/agents/security-reviewer.md` (that file is in the
  standard, not in this repository); the second, after Tyler's decisions,
  reviewed the client forms endpoint, the shared request checks and the secret
  scan. Their reports are summarised under "Independent review" and "Second
  independent review".

## Automated checks

| Check | Command | Result |
| --- | --- | --- |
| Secret scan | `sh scripts/secret-scan.sh --all` (now in the repository, with the pre-commit hook) | Clean, 376 files. In a throwaway repository: `.dev.vars.example` as it is passes; with a made-up Anthropic-style key in it, blocked; `.dev.vars` blocked by name; any staged file holding a made-up key blocked. Before the hook was installed, a copy that adds untracked files found no secret and two reports: `.dev.vars.example` by file name only (holds names, no values; the scan's exceptions know `.env.example` but not `.dev.vars.example`), and line 82 of a vendored skill reference (`.claude/skills/workers-best-practices/references/configuration.md`, a "don't do this" example, in git since before revision 1) |
| Dependency audit | `npm audit --audit-level=high` | 16 known issues (1 critical, 10 high), none introduced here: `package-lock.json` is unchanged. All in build and test tooling (wrangler, miniflare, undici, vite, astro, zod via puppeteer, cross-spawn); the Worker's runtime imports only `@anthropic-ai/sdk`. Logged as a separate task |
| Types | `npx astro check` | 0 errors, 0 warnings |
| Build | `npm run build`, `npm run check` | Pass (73 pages built; 82 pages checked) |
| Tests | `npm test` | 82 of 82 pass (55 one-box quiz, 17 client forms, 10 Worker routes and classic quiz) |
| Browser | `node tools/quiz-test.mjs` (Edge, desktop and phone, keyboard, JavaScript off) | 91 of 91 checks pass |
| Live model run | `npm run quiz:eval` | **Not run**: no real API key on this computer |

## Checklist

| Section | Result | Evidence |
| --- | --- | --- |
| Access control | N/A | Public, anonymous endpoint by design; it reads and writes no stored record. Abuse controls are under Design |
| Configuration | Pass | No CORS headers on any response (curl to `wrangler dev`, every status); error bodies are a bare code (`{"error":"forbidden"}` etc.), `reason` removed from the classic endpoint's errors (`src/worker.ts`); no debug routes; `Cache-Control: no-store`, `X-Content-Type-Options: nosniff` (`src/quiz/handler.ts`, `json()`) |
| Supply chain | Pass | No new dependency. Tests use Node's own runner and the esbuild already installed (`tools/test.mjs`) |
| Secrets and cryptography | Pass | Secrets read only from the Worker `env` (`handler.ts`); no `PUBLIC_` variable; the browser bundle for `/quiz` contains no prompt, no catalogue price and no key (`grep` of `dist/_astro/*.js`); `.dev.vars` and `.dev.vars.*` ignored, `.dev.vars.example` has names only (`git check-ignore`) |
| Injection and input | Pass | Every field checked on the server against the page's limits (`parseAskRequest`, unit tests); body capped at 12 KB while reading (`readCapped`); visitor text marked as data with `<` and `>` neutralised (`userMessage`, unit test); every model string set with `textContent` (`src/scripts/ask.ts`; browser test with `<img onerror>` in the model's text: no element, nothing ran); product links limited to `/products/<slug>` |
| Design | Pass | Fails closed: no secret, reCAPTCHA failure, Claude error, timeout or bad answer all give 403/503 and the page's fallback (unit tests; browser test against the real Worker). Rate limit 6 a minute per address (curl: 7th call 429 with `Retry-After`). Spend limit on the workspace (to be set, see README). Nothing is stored |
| Authentication | N/A | No accounts or sessions. reCAPTCHA v3 checked on every turn with action, score and hostname (`recaptchaV3`) |
| Integrity | Pass | Model output validated before use (`checkAnswer`): ids allow-listed, lengths and enums enforced, retry once then fall back; prices and links added from the catalogue on the server (`toPublic`). Deploys run from the repository (Workers Builds) |
| Logging and alerting | Pass | Log lines hold result, time, turn, attempts, counts and an error code only (unit test with a name, phone, email, token, address and key in the request: none logged; `wrangler dev` log lines read). Cloudflare's own request metadata logging (`observability`) was already on and records no body |
| Error handling | Pass | Missing secrets, Google failure (caught), SDK errors mapped to codes (`claude.ts`), JSON parse errors, a cut-off answer and a refusal each give a safe result (unit tests) |
| Client systems | N/A | No client system is touched |
| AI features | Pass | The model has no tools and no recipients; it can only return JSON in a fixed schema. Injection attempts in the input are data (unit tests on the prompt and tags); the model never sees prices, `forWho` or internal fields (unit test: no `$`, no catalogue price in the prompt); time limit 15 s, `max_tokens` 600, at most 2 calls a turn and 4 turns a quiz. **The live injection test against Claude is not run** (no key) |

## Attack attempts

| What was tried | Expected | What happened |
| --- | --- | --- |
| GET, PUT, OPTIONS preflight | 405 | 405 |
| `text/plain`, form-encoded | 415 | 415 |
| No Origin; `https://evil.example`; `Sec-Fetch-Site: cross-site`; `https://key-stroke.com.au.evil.example`; `null` | 403 | 403 (curl and unit tests) |
| Origin differing only in scheme | 403 | 403 in unit tests. `wrangler dev`'s local proxy appears to rewrite the Origin header for its own host, so this case cannot be shown locally |
| 13 KB body; 12 KB+ body with no Content-Length | 413 | 413 |
| Broken JSON; 801 characters; 4 follow-ups; extra fields; wrong types | 400 | 400 |
| 8 calls in a minute | 429 from the 7th | 6 × 403 (made-up token), then 429 with `Retry-After: 60` |
| Made-up reCAPTCHA token | 403 before Claude | 403; no Claude call (unit test counts calls) |
| Model returns unknown ids, a price field, overlong text, a 4th question | Dropped or refused, retry, then fallback | As expected (unit tests) |
| Model text containing HTML | Shown as text | Shown as text; no element created; script did not run (Edge) |
| Edited result in session storage with a `javascript:` link | Link not used | Not exercised in a browser. By reading the code: every result link goes through `productLink`, which allows `/products/<slug>` only (`src/scripts/ask.ts`). Only the visitor's own tab can write that storage |
| Secrets removed | 503, nothing internal said | `{"error":"unavailable"}` |
| Prompt injection against the real model | Normal result, nothing leaked | **Not run** (no key). Harness ready: `npm run quiz:eval` checks every answer for prompt text, `$` and catalogue prices |

## Independent review

A fresh subagent, briefed with `.claude/agents/security-reviewer.md` and the
owner's requirements, read every changed and new file in full, ran the secret
scan, `npm audit`, `npm test` and `astro check`, and probed `wrangler dev`
with about 20 requests. It did not run the browser walk or the live model
eval. Verdict: **Do not ship**, because of finding R1. Its findings and what
was done:

| # | Severity | Finding | Done |
| --- | --- | --- | --- |
| R1 | High | The live Privacy Policy says nothing typed reaches the model; the page's "we keep nothing you typed" was also too broad | Closed: Tyler approved the wording (9 Dec 2026); Privacy Policy and Website Terms v1.5 are in `src/content/legal.json` in this change, so they go live with the quiz (checked on `/privacy` and `/terms` in `wrangler dev`). Page line reworded to "Nothing you typed reaches us unless you send this form." |
| R2 | Medium | The live eval (including the injection input) has not run; model, prompt version, eval results and data flows are not recorded in Build Standard paperwork, which the repository lacks | Open: needs a real key; paperwork flagged for Tyler |
| R3 | Low | The model's free text was checked for length only, so it could carry a price, link or phone number | Fixed: `forbidden()` in `src/quiz/ask.ts` refuses links and contact details everywhere, and prices and percentages in the reasons, question and options; retry then fallback; 2 tests |
| R4 | Low | IPv6 visitors could step through their /64; the two quizzes had separate allowances | Fixed: `rateKey()` counts IPv6 by /64, shared by both quizzes; test added. Spend limit to be set (README) |
| R5 | Low | A malformed result in the tab's storage could leave the page blank | Fixed: every answer and stored result is checked for shape first; a bad stored result is cleared and the box shown (`isDone`, `isAsked`, `restore` in `src/scripts/ask.ts`) |
| R6 | Low | No pre-commit secret scan installed; it would block `.dev.vars.example` | Fixed: the Build Standard hook and scan are installed (`core.hooksPath .githooks`); `.dev.vars.example` is exempt by name like `.env.example`, so its contents are still scanned (approved by Tyler; see S1) |
| R7 | Low | README and comments said the logs never hold an address, but Cloudflare's invocation logs record headers | Fixed: README and `handler.ts` now say "the Worker's own log lines" and describe Cloudflare's logs; turning those logs off is Tyler's call |
| R8 | Low | `docs/quiz-one-box.md` holds internal notes and the planned spend figure, in a public repository | Fixed: the spend figure removed; Tyler's rule is no personal information in the public repository, and this file and the design note hold none (searched for personal email addresses, phone numbers, private paths and keys) |
| R9 | Low | The classic endpoint: `Origin: null` gave 500, a chunked body was read in full, reCAPTCHA had no time limit or hostname check | Fixed: it now uses `sameOrigin`, `readCapped` and `recaptchaV3` from the handler; curl gives 403, 413, 415, 400 as expected |

The reviewer also confirmed, with evidence, that secrets stay in the Worker,
nothing secret reaches the browser bundle, POST and JSON only, the size and
text limits, the 4-turn cap, same-origin with no CORS, the 429, reCAPTCHA on
every call, the prompt treating visitor text as data, no prices in the
prompt, no tools, the output validation, text-only rendering, clean log
lines, uninformative errors and the fallback.

## Findings

| # | Severity | Finding | Location | Status |
| --- | --- | --- | --- | --- |
| 1 | Low | Placeholder text in the box was 3.87:1 against its background | `src/styles/pages.css` | Fixed (6.56:1) |
| 2 | Low | Origin check compared host only, not scheme | `src/quiz/handler.ts` `sameOrigin` | Fixed (full origin; unit tests added) |
| 3 | Low | Product links on the result trusted the stored result | `src/scripts/ask.ts` | Fixed (`productLink`) |
| 4 | High (R1) | The live Privacy Policy says "nothing you type reaches the model", which this change makes untrue | `src/content/legal.json` | Closed: v1.5 approved by Tyler and in this change |
| 5 | Low | Rate limit is 6 a minute per address per Cloudflare location, not 10 per 10 minutes as asked; a longer window needs a Business-plan WAF rule | `wrangler.jsonc` | Accepted by Tyler, 9 Dec 2026 (not expected to be reached). Backstopped by the workspace spend limit; Tyler to confirm |
| 6 | Low (R6) | `.dev.vars.example` is reported by the secret scan by name; no pre-commit hook installed | `.dev.vars.example` | Fixed (see R6) |
| 7 | Medium (R2) | Live eval not run; Build Standard paperwork missing | `docs/` | Open |
| 8 | Low (R3, R4, R5, R7, R9) | See "Independent review" | various | Fixed; tests and curl re-run |
| 9 | Low | The client forms endpoint: `Origin: null` or a malformed Origin, and a `null` body, threw (Cloudflare answers 500); a missing Origin, an `http://` Origin and `Sec-Fetch-Site: cross-site` got past the origin check; any content type was accepted; a body without `Content-Length` was read in full (2 MB read, then 400); IPv6 visitors were limited per address. Shown by running the Worker's code before the fix | `src/worker.ts`, `clientForm` | Fixed (Tyler asked for it, 9 Dec 2026): `src/onboarding/endpoint.ts` with `src/lib/request.ts`; after: 403, 403, 400, 415, 413 after 64 KB, /64 key; 10 unit tests (`tests/client.test.ts`). Passcode handling (12+ characters, hashed constant-time compare, same answer for a wrong passcode and an unknown form, no caching, no logging) was already sound |
| 10 | Info | Worker JSON replies outside the quiz did not send `X-Content-Type-Options: nosniff` | `src/worker.ts` | Fixed: one shared `json()` |

## Second independent review

A fresh subagent reviewed `src/onboarding/endpoint.ts`, `src/lib/request.ts`,
their use in both quizzes, the tests and the secret scan setup, running the
code in Node with throwaway scripts. Verdict: **ship after fixes**, nothing
Critical or High. All fixed and re-tested:

| # | Severity | Finding | Done |
| --- | --- | --- | --- |
| S1 | Medium | The `.secretscanignore` line for `.dev.vars.example` skipped its contents too, so a real key typed into the template would be committed (shown in a throwaway repository) | Fixed: the line removed; the scan exempts `.dev.vars.example` by name like `.env.example` and still scans its contents. Re-tested: a key in it is blocked |
| S2 | Low | A body stream that breaks threw out of `readCapped`, so all three endpoints answered 500 | Fixed: `readCapped` returns "unreadable", answered 400; tests on all three |
| S3 | Low | No `.gitattributes`: a Windows checkout gives the scan's files CRLF endings, breaking ignore patterns (fails closed) and the hook's first line elsewhere | Fixed: `.gitattributes` keeps them LF |
| S4 | Low | The hook is not executable in git on this computer, so macOS and Linux clones would skip it; no CI | Open: `git add --chmod=+x .githooks/pre-commit` when committing (written in the design note); CI is in the Build Standard gap list |
| S5 | Low | Test gaps: the Content-Length check, a broken body, a missing address, the rate limit's order, built-in names as ids, logging, an id with a passcode but no form and the reverse, and no tests at all for the classic endpoint and the routes | Fixed: 19 tests added (`tests/client.test.ts`, `tests/ask.test.ts`, new `tests/worker.test.ts`) |
| S6 | Info | A stored passcode of only spaces or dashes matched an empty passcode (only we can set one) | Fixed in `src/onboarding/sealed.ts`; test added |
| S7 | Info | No rate limit if `ONBOARD_LIMIT` is missing, and `/api/health` did not say | `/api/health` now reports `onboardLimit`; the binding is in `wrangler.jsonc` |
| S8 | Info | `secret-scan:allow` on the documentation example also silenced the token rules on that line | Fixed: the line says "(example only)" instead, which the placeholder rule already accepts |
| S9 | Info | The classic quiz's 405 had no `Allow` header | Fixed; tested |

It also confirmed, with evidence: POST and JSON only, same origin by scheme,
host and port (including userinfo tricks, `null` and malformed Origins), no
CORS, the rate limit before the body is read and before reCAPTCHA and Claude,
the 1 KB cap while streaming, every malformed body a 4xx, prototype tricks
refused, a wrong passcode and an unknown form identical in status, body and
headers (about 2 microseconds apart over 3,000 runs), no caching and no
logging of the id, passcode or address, and odd IPv6 strings never throwing in
`rateKey`.

## Not checked

- Claude's real answers, including the injection input, the follow-up rate and
  the cost: no API key on this computer. Run `npm run quiz:eval -- --runs 3`
  with the new workspace's key before go-live.
- A real reCAPTCHA token end to end: needs a real secret and `localhost` on the
  site key.
- Behaviour under Cloudflare's production network (the rate limit counts per
  location; the binding is eventually consistent).
- Firefox and Safari's engine: only Edge was used for the quiz walk.
- The pre-existing `tools/forms.mjs` failures and `npm audit` issues, logged as
  separate tasks.

This audit lowers risk; it does not show the change is free of
vulnerabilities.

## Outcome

- [x] No open Critical or High findings: R1 closed by the approved v1.5 wording in this change; the second review found none
- [x] Failed checks re-run after fixes (unit tests 82 of 82, browser walk 91 of 91, products checks, probes of all three endpoints, secret scan in the repository and a throwaway one)
- [x] Limits of this audit stated above
