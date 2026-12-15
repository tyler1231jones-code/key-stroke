// npm run check
//
// Reads the rendered text of the built pages (text nodes only: not markup,
// scripts or styles) and the built CSS, and fails on:
//   - a banned word outside an approved copy bank line
//   - an exclamation mark or an emoji in text
//   - font-style: italic, a radius above 6px, or a colour value that is not a token
//   - a keystroke or dollar figure in text that does not match a value in a
//     content file or one computed from the ledger
//   - text written for the builder, not the customer: TODO, demo labels, the
//     old audience limit, internal terms (ledger, baseline, unit and practice
//     numbers) anywhere but the counting page
//   - a dollar figure on any page but /savers, the one place prices are shown,
//     apart from the website builds' prices on the products pages and a
//     threshold in law ("$3 million") on the legal pages
//   - the word GST on any page but /terms: no price or plan names it
//   - a disabled control
//   - a crew card without the tag "AI agent"
//   - in a blog post ([data-post-body]): a figure (a percentage, a figure of
//     1,000 or more, or a number with a unit such as hours, days, staff or
//     keystrokes) whose paragraph, list item or table carries no source. A
//     source is a link (to the page the figure comes from, or out) or a
//     footnote. Figures inside [data-sample] are made up to show a method;
//     each such block must say "sample". The footnotes themselves are sources.
//   - US spelling (color, organize, center, percent and so on) on any page
//   - a client's name, people or domain, read from clients/ (kept out of git)
//     when that folder is on this computer, on any page or in the AI files
//   - while no case is published (every cases.json record marked demo): a
//     built case page, or a link to /cases from a page, the sitemap or the AI
//     files
// A figure that is sourced in a post may be repeated elsewhere on the site
// (in the post's description, or a list of posts) without its link.
// Text inside [data-artefact] is skipped for the figure checks: artefacts show
// invented sample rows. The dollar rule has no exceptions and reads them too.
// Colours and radii inside a service demonstration are --demo-* properties
// (src/styles/demos.css); those declarations are the one place a colour that
// is not a token is allowed.
// Warns, without failing, on any TODO left in site.json. Whether the content
// is fit to publish is a separate question, answered by tools/predeploy.mjs.
//
// Run after `npm run build`.
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'parse5';
import { total, totalWeekAgo, accrual, clearedPerYear, roundDownHundred } from '../src/lib/ledger.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
const content = join(root, 'src', 'content');
const json = (name) => JSON.parse(readFileSync(join(content, name), 'utf8'));

const failures = [];
const warnings = [];
const fail = (where, what) => failures.push(`${where}: ${what}`);

if (!existsSync(dist)) {
  console.error('dist/ not found. Run `npm run build` first.');
  process.exit(1);
}

/* ---------- What is allowed ---------- */

// The approved copy bank, as written. A banned word inside one of these lines is permitted.
const APPROVED = [
  'Let us push the buttons for you.',
  "We don't sell transformation. We sell a smaller number than the one you've got.",
  'Somebody in your office types the same invoice details three times. We counted.',
  'Your quote lives in four places. It should live in one and tell the other three.',
  'We rebuilt the intake so the form writes the job. Nobody retypes the address.',
  'The crew runs at 4am. Nobody types anything.',
  'An agent does not get bored on the four hundredth invoice, which is the entire point.',
  "We quote the build. We don't quote the transformation, because there isn't one.",
  "We counted. Here's the number.",
];

// Three copy bank lines the brief excludes. They must not appear at all.
const EXCLUDED = [/seven agents/i, /you don.t pay for the month/i, /812,000/];

const BANNED = [
  /\bAI[- ]powered\b/i, /\bseamless/i, /\bnext[- ]generation\b/i, /\bsolutions that scale\b/i, /\bunlock/i,
  /\bdigital experiences?\b/i, /\btransformation/i, /\bjourney/i, /\bempower/i, /\bleverag/i, /\brobust/i,
  /\binnovati/i, /\bcutting[- ]edge\b/i, /\bgame[- ]changing\b/i, /\bbest[- ]in[- ]class\b/i, /\bsynerg/i,
  /\bstreamlin/i, /\bsupercharg/i, /\brevolutioni[sz]/i, /\breimagin/i,
];

// Wording that was for the builder or the principals, not for a customer.
const NOT_FOR_CUSTOMERS = [
  [/\bTODO\b/, 'prints TODO'],
  [/demonstration (figure|build)/i, 'carries a demo label'],
  [/figures illustrative/i, 'carries a demo label'],
  [/not a person/i, 'carries the old "Not a person." line'],
  [/stand in for a photo shoot/i, 'carries the stand-in notice'],
  [/not connected yet/i, 'says a control is not connected'],
  [/\b5\s*(?:–|-|to)\s*50\b/, 'limits who the service is for (5 to 50 staff)'],
];
// Internal terms stay off customer pages. The counting page is where they are explained.
const INTERNAL = [
  [/\bledger\b/i, 'ledger'],
  [/\bbaseline\b/i, 'baseline'],
  [/\bUnit \d\d\b/, 'a unit number'],
  [/\bPractice \d\d\b/i, 'a practice number'],
  [/\bCase \d{3}\b/, 'a case number'],
];
// Australian English. Each pattern is the US form; the second value is ours.
const US_SPELLING = [
  [/\bcolor(?:s|ed|ing|ful)?\b/i, 'colour'], [/\bfavor(?:s|ed|ing|ite|ites)?\b/i, 'favour'], [/\bbehavior(?:s|al)?\b/i, 'behaviour'],
  [/\bhonor(?:s|ed)?\b/i, 'honour'], [/\blabor\b/i, 'labour'], [/\bneighbor/i, 'neighbour'], [/\bcenter(?:s|ed)?\b/i, 'centre'],
  [/\bcatalogs?\b/i, 'catalogue'], [/\banalyz/i, 'analyse'], [/\b(?:cancel|travel|label|model|signal)(?:ed|ing)\b/i, 'a doubled l (labelled)'],
  [/\bfulfill(?:s|ment)?\b/i, 'fulfil'], [/\benroll(?:s|ment)?\b/i, 'enrol'], [/\bgray\b/i, 'grey'], [/\bdefense\b/i, 'defence'],
  [/\boffense\b/i, 'offence'], [/\bpercent\b/i, 'per cent'], [/\baluminum\b/i, 'aluminium'],
  [/\b(?!(?:prizes?|seiz(?:e|es|ed|ing)|maize|capsiz(?:e|ed)|resiz(?:e|es|ed|ing)|oversized?|downsiz(?:e|ed|ing))\b)[a-z]{2,}iz(?:e|es|ed|ing|ation|ations|er|ers)\b/i, '-ise, -isation'],
];

// A figure in a blog post: a dollar figure, a percentage, a figure of 1,000 or more, or a number with a unit.
const UNIT = 'hours?|hrs?|minutes?|mins?|days?|weeks?|months?|years?|keystrokes?|clicks?|staff|employees|people|businesses|times|invoices|quotes|jobs';
const POST_FIGURE = new RegExp(
  String.raw`\$\s?\d[\d,]*(?:\.\d+)?|\d+(?:\.\d+)?\s?(?:%|per\s?cent\b)|\b\d{1,3}(?:,\d{3})+\b|\b\d+(?:\.\d+)?(?:\s?(?:–|-|to)\s?\d+(?:\.\d+)?)?\s(?:${UNIT})\b`,
  'gi',
);

// Clients' names, people and domains, from the plain client forms in clients/. That folder is kept out of git, so
// this rule runs on this computer only, and no name is ever written into this file or printed by it.
function clientPatterns() {
  const dir = join(root, 'clients');
  if (!existsSync(dir)) return [];
  const out = [];
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  for (const file of readdirSync(dir).filter((f) => /\.(ts|js|mjs|json)$/.test(f) && f !== 'passcodes.json')) {
    const text = readFileSync(join(dir, file), 'utf8');
    const names = new Set();
    for (const m of text.matchAll(/\bclient:\s*['"]([^'"]{3,})['"]/g)) names.add(esc(m[1]).replace(/\s+/g, '\\s*'));
    for (const m of text.matchAll(/\bname:\s*['"]([A-Z][a-z]+ [A-Z][A-Za-z'-]+)['"]\s*,\s*role:/g)) names.add(esc(m[1]));
    for (const m of text.matchAll(/@([a-z0-9-]+)((?:\.[a-z0-9-]+)+)/gi)) {
      if (/^key-stroke$/i.test(m[1])) continue;
      names.add(esc(m[1] + m[2]));
      if (m[1].length >= 5) names.add(`\\b${esc(m[1])}\\b`);
    }
    for (const n of names) out.push({ re: new RegExp(n, 'i'), file });
  }
  return out;
}
const CLIENTS = clientPatterns();
const namesClient = (text) => CLIENTS.find((c) => c.re.test(text));

// The design system rationed the word "automation" to once a page. Revision 2
// names a service and a product after it and asks for it in titles, so that
// ration is no longer checked.

// Example figures quoted in the published counting method. They illustrate the method; they are not claims.
const METHOD_EXAMPLES = [1920, 14600];

const TOKENS = ['base-000', 'base-100', 'base-900', 'rule', 'hairline', 'ink', 'ink-muted', 'ink-inverse', 'readout', 'live', 'signal', 'signal-inverse', 'focus', 'shadow-rest', 'shadow-press'];

const NAMED_COLOURS = new Set('black white red green blue yellow orange purple pink brown gray grey silver gold navy teal aqua cyan magenta maroon olive lime fuchsia beige ivory tan coral salmon khaki crimson indigo violet turquoise orchid plum lavender azure snow linen wheat tomato sienna peru chocolate firebrick whitesmoke gainsboro lightgray lightgrey darkgray darkgrey dimgray dimgrey slategray slategrey rebeccapurple steelblue royalblue skyblue'.split(' '));

/* ---------- Figures the site may state ---------- */

function numbersIn(value, out) {
  if (typeof value === 'number') out.add(value);
  else if (Array.isArray(value)) value.forEach((v) => numbersIn(v, out));
  else if (value && typeof value === 'object') Object.values(value).forEach((v) => numbersIn(v, out));
}
function stringsIn(value, out) {
  if (typeof value === 'string') out.push(value);
  else if (Array.isArray(value)) value.forEach((v) => stringsIn(v, out));
  else if (value && typeof value === 'object') Object.values(value).forEach((v) => stringsIn(v, out));
}

const site = json('site.json');
const ledgerAll = json('ledger.json');
const casesAll = json('cases.json');
const live = (rows) => (site.demo ? rows : rows.filter((r) => !r.demo));
const ledger = live(ledgerAll);
const cases = live(casesAll);
const sources = ['site.json', 'cases.json', 'ledger.json', 'crew.json', 'products.json', 'prices.json', 'legal.json', 'shiftReport.json', 'quiz.json', 'services.json', 'faqs.json', 'onboarding.json', 'catalogue.json'].map(json);

function allowedFor(date) {
  const numbers = new Set([0]);
  sources.forEach((s) => numbersIn(s, numbers));
  METHOD_EXAMPLES.forEach((n) => numbers.add(n));
  // Computed from the ledger.
  for (const row of ledger) {
    numbers.add(clearedPerYear(row));
    numbers.add(roundDownHundred(accrual(row, date)));
  }
  const today = total(ledger, date);
  const weekAgo = totalWeekAgo(ledger, date);
  numbers.add(today).add(weekAgo).add(today - weekAgo);
  for (const unit of new Set(ledger.map((r) => r.crewUnit))) numbers.add(total(ledger.filter((r) => r.crewUnit === unit), date));
  for (const service of new Set(cases.map((c) => c.service))) {
    const rows = ledger.filter((r) => cases.find((c) => c.id === r.caseId)?.service === service);
    numbers.add(rows.reduce((t, r) => t + clearedPerYear(r), 0));
    numbers.add(rows.reduce((t, r) => t + r.baselinePerYear, 0));
    numbers.add(rows.reduce((t, r) => t + r.remainingPerYear, 0));
  }
  return numbers;
}

const strings = [];
sources.forEach((s) => stringsIn(s, strings));
const allowedDollars = new Set();
for (const s of strings) for (const m of s.matchAll(/\$\d[\d,]*(?:\.\d+)?/g)) allowedDollars.add(m[0]);
// The one product whose price is published (PRICED in src/lib/catalogue.ts).
const buildDollars = new Set(json('catalogue.json').products.find((p) => p.slug === 'website-build')?.price.match(/\$\d[\d,]*/g) ?? []);

const introTally = json('services.json').reduce((n, s) => n + s.name.split(' ')[0].length, 0);

/* ---------- Reading the built pages ---------- */

function walk(dir, ext, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, ext, out);
    else if (p.endsWith(ext)) out.push(p);
  }
  return out;
}

const BLOCK = new Set('address article aside blockquote body br caption dd details div dl dt fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 header hr html label legend li main nav ol p section summary table tbody td tfoot th thead title tr ul option button'.split(' '));
const SKIP = new Set(['script', 'style', 'template', 'svg']);
const attr = (node, name) => node.attrs?.find((a) => a.name === name)?.value;
const hasClass = (node, cls) => (attr(node, 'class') ?? '').split(/\s+/).includes(cls);

const textOf = (node) => {
  if (node.nodeName === '#text') return node.value;
  return (node.childNodes ?? []).map(textOf).join('');
};
// What a reader reads in a block: no scripts, styles or drawings.
const readable = (node) => {
  if (node.nodeName === '#text') return node.value;
  if (node.tagName && SKIP.has(node.tagName)) return '';
  return (node.childNodes ?? []).map(readable).join('');
};
const linkIn = (node) => (node.tagName === 'a' && attr(node, 'href') !== undefined) || (node.childNodes ?? []).some(linkIn);
const LEAF = new Set(['p', 'h2', 'h3', 'h4', 'h5', 'h6', 'dt', 'dd', 'figcaption']);

/**
 * A blog post's body as the blocks a reader reads: each paragraph, heading,
 * list item and table, with whether it carries a source. Sample blocks and the
 * footnotes are returned apart.
 */
function postBlocks(body) {
  const blocks = [];
  const samples = [];
  const walkBlock = (node, prev) => {
    if (!node.tagName || SKIP.has(node.tagName)) return;
    if (attr(node, 'data-sample') !== undefined) return void samples.push(readable(node));
    if (attr(node, 'data-footnotes') !== undefined) return;
    if (node.tagName === 'table') return void blocks.push({ text: readable(node), sourced: linkIn(node) || Boolean(prev && linkIn(prev)) });
    const kids = (node.childNodes ?? []).filter((c) => c.tagName);
    if (LEAF.has(node.tagName)) return void blocks.push({ text: readable(node), sourced: linkIn(node) });
    if (node.tagName === 'li' && !kids.some((c) => c.tagName === 'p')) {
      // The item's own words, apart from any list inside it.
      const own = { ...node, childNodes: (node.childNodes ?? []).filter((c) => c.tagName !== 'ul' && c.tagName !== 'ol') };
      blocks.push({ text: readable(own), sourced: linkIn(own) });
      for (const c of kids) if (c.tagName === 'ul' || c.tagName === 'ol') walkBlock(c, null);
      return;
    }
    let before = prev;
    for (const c of kids) {
      walkBlock(c, before);
      before = c;
    }
  };
  walkBlock(body, null);
  return { blocks, samples };
}

function readPage(html) {
  const doc = parse(html, { scriptingEnabled: false });
  // text: every word a reader sees. outside: the same, less a blog post's body, whose figures are checked against
  // their sources instead (postBlocks).
  const page = { text: '', all: '', outside: '', post: null, counters: [], tallies: [], h1: 0, robots: null, buildDate: null, redirect: false, disabled: 0, crewCards: 0, crewCardsMarked: 0, styles: [], inline: [] };
  let inPost = 0;
  const visit = (node) => {
    const tag = node.tagName;
    if (tag === 'style') page.styles.push(textOf(node));
    if (tag === 'meta') {
      if (attr(node, 'name') === 'robots') page.robots = attr(node, 'content');
      if (attr(node, 'name') === 'ks-build-date') page.buildDate = attr(node, 'content');
      if (attr(node, 'name') === 'description') add(`\n${attr(node, 'content')}\n`);
      if ((attr(node, 'http-equiv') ?? '').toLowerCase() === 'refresh') page.redirect = true;
    }
    if (node.attrs) {
      for (const a of node.attrs) {
        if (a.name === 'style' || a.name === 'fill' || a.name === 'stroke') page.inline.push(`${a.name}:${a.value}`);
        if (a.name === 'aria-label' || a.name === 'alt') add(`\n${a.value}\n`);
        if (a.name === 'disabled' || (a.name === 'aria-disabled' && a.value === 'true')) page.disabled++;
      }
    }
    if (tag && SKIP.has(tag)) return;
    if (node.attrs && attr(node, 'data-artefact') !== undefined) {
      page.all += ` ${textOf(node)} `; // sample data: read only by the dollar rule
      return;
    }
    if (tag === 'h1') page.h1++;
    if (tag && hasClass(node, 'crew-card')) {
      page.crewCards++;
      // The tag itself, as its own element: not the words somewhere in the card's copy.
      const tagged = (n) => (n.tagName && hasClass(n, 'tag') && textOf(n).trim() === 'AI agent') || (n.childNodes ?? []).some(tagged);
      if (tagged(node)) page.crewCardsMarked++;
    }
    // The intro's counter holds every digit it rolls through, so it is checked by the figure it ends on.
    if (tag && hasClass(node, 'ctr') && attr(node, 'data-figure') === 'tally') page.tallies.push(Number(attr(node, 'data-value')));
    else if (tag && hasClass(node, 'ctr') && attr(node, 'data-figure') !== 'other') {
      page.counters.push(textOf(node).replace(/\s+/g, ''));
    }
    // A blog post's body: its figures are read block by block, against their sources.
    const post = node.attrs && attr(node, 'data-post-body') !== undefined;
    if (post) {
      page.post = postBlocks(node);
      inPost++;
    }
    if (node.nodeName === '#text') {
      add(node.value);
      page.all += node.value;
    }
    if (tag && BLOCK.has(tag)) add('\n');
    for (const child of node.childNodes ?? []) visit(child);
    if (tag && BLOCK.has(tag)) add('\n');
    if (post) inPost--;
  };
  const add = (s) => {
    page.text += s;
    if (!inPost) page.outside += s;
  };
  visit(doc);
  page.outside = page.outside.replace(/[ \t ]+/g, ' ').replace(/\s*\n\s*/g, '\n');
  page.text = page.text.replace(/[ \t ]+/g, ' ').replace(/\s*\n\s*/g, '\n');
  return page;
}

const toNumber = (s) => Number(s.replace(/,/g, ''));

const built = walk(dist, '.html').map((file) => ({ where: relative(dist, file).replace(/\\/g, '/'), page: readPage(readFileSync(file, 'utf8')) }));

// Figures a blog post states with a source beside them. They may be repeated without it elsewhere on the site.
const sourced = new Set();
for (const { page } of built) {
  for (const b of page.post?.blocks ?? []) {
    if (!b.sourced) continue;
    for (const m of b.text.matchAll(/\d[\d,]*(?:\.\d+)?/g)) sourced.add(toNumber(m[0]));
  }
}

for (const { where, page } of built) {
  if (page.redirect) continue; // a redirect written by Astro: no content of its own
  const dated = allowedFor(page.buildDate ?? new Date().toISOString().slice(0, 10));
  const allowed = { has: (n) => dated.has(n) || sourced.has(n) };

  // A blog post: every figure has its source beside it, or is a sample that says so.
  if (page.post) {
    for (const b of page.post.blocks) {
      if (b.sourced) continue;
      for (const m of b.text.matchAll(POST_FIGURE)) {
        if (/^\d{1,3}(,\d{3})+$/.test(m[0]) && dated.has(toNumber(m[0]))) continue; // a figure already in a content file
        fail(where, `figure "${m[0]}" has no source beside it: "${b.text.replace(/\s+/g, ' ').trim().slice(0, 80)}". Link to where it comes from, add a footnote, or put it in a sample block`);
      }
    }
    for (const s of page.post.samples) {
      if (!/\bsample\b/i.test(s)) fail(where, `a [data-sample] block does not say it holds sample figures: "${s.replace(/\s+/g, ' ').trim().slice(0, 60)}"`);
    }
  }

  // Australian English.
  for (const [pattern, ours] of US_SPELLING) {
    const m = page.text.match(pattern);
    if (m) fail(where, `US spelling "${m[0]}": Australian English uses ${ours}`);
  }

  // A client is never named on the site (clients/ on this computer).
  const client = namesClient(page.text) ?? namesClient(page.all);
  if (client) fail(where, `names a client from clients/${client.file}. The name is not printed here`);

  // Words.
  let text = page.text;
  for (const line of EXCLUDED) if (line.test(text)) fail(where, `uses a copy bank line the brief excludes (${line})`);
  for (const line of APPROVED) text = text.split(line).join(' ').split(line.toUpperCase()).join(' ');
  for (const word of BANNED) {
    const m = text.match(word);
    if (m) fail(where, `banned word "${m[0]}" outside an approved copy bank line`);
  }
  // The privacy policy, the terms, the security statement and the AI use
  // policy are the principals' own legal wording. They may name the ledger,
  // demonstration builds and software agents, and say an agent is not a
  // person; they still may not print TODO.
  const legalDoc = /^(privacy|terms|security|ai)(\.html|\/|$)/.test(where);
  // The products pages print the catalogue (catalogue.json) word for word,
  // and it keeps "Not a person." on the two crew products.
  const catalogue = /^products(\.html|\/)/.test(where);
  for (const [pattern, what] of NOT_FOR_CUSTOMERS) {
    if (legalDoc && what !== 'prints TODO') continue;
    if (catalogue && what.includes('Not a person')) continue;
    const m = page.text.match(pattern);
    if (m) fail(where, `${what}: "${page.text.split('\n').find((l) => pattern.test(l))?.trim().slice(0, 80)}"`);
  }
  if (!legalDoc && !/^counting(\.html|\/|$)/.test(where)) {
    for (const [pattern, what] of INTERNAL) {
      if (pattern.test(page.text)) fail(where, `uses ${what}, an internal term: "${page.text.split('\n').find((l) => pattern.test(l))?.trim().slice(0, 80)}"`);
    }
  }
  if (page.disabled) fail(where, `${page.disabled} disabled control(s); a control that cannot be used is left off the page`);
  if (text.includes('!')) fail(where, `exclamation mark in text: "${text.split('\n').find((l) => l.includes('!'))?.trim().slice(0, 80)}"`);
  // The copyright, registered and trade mark signs are text, not emoji.
  const emoji = text.replace(/[©®™]/g, '').match(/\p{Extended_Pictographic}/u);
  if (emoji) fail(where, `emoji in text: ${emoji[0]}`);

  // GST is named nowhere beside a price or a plan: it does not apply, and the price shown is the price paid
  // (27 November 2026). The website terms say so once. Sample documents in an artefact are not read here.
  if (/\bGST\b/i.test(page.text) && !/^terms(\.html|\/|$)/.test(where)) {
    fail(where, `GST is named in text: "${page.text.split('\n').find((l) => /\bGST\b/i.test(l))?.trim().slice(0, 80)}". No price or plan names GST; only /terms does`);
  }

  // Figures. Prices are shown on the Savers page and nowhere else, apart from
  // the terms a client accepts on an onboarding form (onboarding.json), which
  // is never indexed or linked from the site.
  // The products pages may show the website builds' prices and no other: since
  // 16 November 2026 every other product is quoted once scoped.
  const savers = /^savers(\.html|\/|$)/.test(where) || /^onboard(\.html|\/)/.test(where);
  // A legal page may name a threshold in law, such as the Privacy Act's $3 million turnover test in the privacy
  // policy (v1.6, 15 December 2026). That is not a price. Any other dollar figure on a legal page still fails.
  const inLaw = (m) => legalDoc && /^ million\b/.test(page.all.slice(m.index + m[0].length));
  for (const m of page.all.matchAll(/\$\s?\d[\d,]*(?:\.\d+)?/g)) {
    if (inLaw(m)) continue;
    if (catalogue && !buildDollars.has(m[0])) fail(where, `dollar figure ${m[0]}: the products pages show the website builds' prices and no other`);
    else if (!savers && !catalogue) fail(where, `dollar figure ${m[0]}: prices appear on /savers and nowhere else`);
    else if (!allowedDollars.has(m[0])) fail(where, `dollar figure ${m[0]} is not in a content file`);
  }
  // A blog post's own body was read above, against its sources.
  for (const m of page.outside.matchAll(/(?<![$\d,.])(\d{1,3}(?:,\d{3})+)(?![\d,]*\.\d)/g)) {
    if (!allowed.has(toNumber(m[1]))) fail(where, `figure ${m[1]} is not in a content file and is not computed from the ledger`);
  }
  // Same line only: a year at the end of one block is not a figure for the next.
  // Not in capitals: "2026 KEYSTROKE" in the copyright line is the firm's name.
  for (const m of page.outside.matchAll(/(?<![$\d,.])(\d[\d,]*) +[kK]eystrokes?\b/g)) {
    if (!allowed.has(toNumber(m[1]))) fail(where, `keystroke figure ${m[1]} is not in a content file and is not computed from the ledger`);
  }
  // The homepage intro counts the keystrokes it types: the letters in the first word of each service's name.
  for (const n of page.tallies) {
    if (n !== introTally) fail(where, `the intro's counter ends on ${n}, but the words it types (the first word of each service in services.json) have ${introTally} letters`);
  }
  for (const c of page.counters) {
    if (c !== '' && !allowed.has(toNumber(c))) fail(where, `counter shows ${c}, which is not in a content file and is not computed from the ledger`);
  }

  // Structure the brief asks for.
  if (page.h1 !== 1) fail(where, `${page.h1} h1 elements; there must be one`);
  if (site.demo && !/noindex/.test(page.robots ?? '')) fail(where, 'demo mode is on but the page does not carry noindex');
  if (page.crewCards !== page.crewCardsMarked) fail(where, 'a crew card is missing the tag "AI agent"');

  checkCss(where, page.styles.join('\n'));
  checkCss(`${where} (inline)`, page.inline.map((d) => `x{${d}}`).join('\n'));
}

/* ---------- Reading the built CSS ---------- */

function checkCss(where, cssText) {
  if (!cssText.trim()) return;
  let css = cssText.replace(/\/\*[\s\S]*?\*\//g, '');
  if (/font-style\s*:\s*(italic|oblique)/i.test(css)) fail(where, 'font-style: italic');
  for (const m of css.matchAll(/border(?:-[a-z]+)*-radius\s*:\s*([^;}]+)/gi)) {
    for (const v of m[1].matchAll(/(-?[\d.]+)(px|%|em|rem|vw|vh)?/g)) {
      const n = Number(v[1]);
      if (!n) continue;
      if (v[2] !== 'px' || n > 6) fail(where, `radius above 6px: border-radius: ${m[1].trim()}`);
    }
  }
  // Token declarations are where colour values live. Everything else must use them.
  css = css.replace(new RegExp(`--(?:${TOKENS.join('|')})\\s*:[^;}]+`, 'g'), '');
  // So are the --demo-* declarations: colour inside a demonstration stage.
  css = css.replace(/--demo-[a-z0-9-]+\s*:[^;}]+/g, '');
  for (const m of css.matchAll(/#[0-9a-f]{3,8}\b/gi)) {
    if (/^#0{4}$|^#0{8}$/i.test(m[0])) continue; // "transparent", as a minifier writes it
    fail(where, `colour ${m[0]} is not a token`);
  }
  for (const m of css.matchAll(/\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\([^)]*\)/gi)) fail(where, `colour ${m[0]} is not a token`);
  for (const m of css.matchAll(/(?:^|[;{\s])((?:background|border|outline|text-decoration|column-rule|caret|accent|fill|stroke|color|box-shadow)[a-z-]*)\s*:\s*([^;}]+)/gi)) {
    // A custom property's own name may contain a colour word; its use is not a named colour.
    for (const word of m[2].toLowerCase().replace(/var\(--[a-z0-9-]+\)/g, ' ').match(/[a-z]+/g) ?? []) {
      if (NAMED_COLOURS.has(word)) fail(where, `named colour "${word}" in ${m[1]}: ${m[2].trim()}`);
    }
  }
}

for (const file of walk(dist, '.css')) checkCss(relative(dist, file).replace(/\\/g, '/'), readFileSync(file, 'utf8'));

/* ---------- The files for AI tools (/llms.txt, /llms-full.txt) ---------- */
// Plain text, not pages, but the same voice and the same price rule apply.
for (const name of ['llms.txt', 'llms-full.txt']) {
  const file = join(dist, name);
  if (!existsSync(file)) continue;
  let text = readFileSync(file, 'utf8');
  for (const line of APPROVED) text = text.split(line).join(' ');
  for (const word of BANNED) {
    const m = text.match(word);
    if (m) fail(name, `banned word "${m[0]}"`);
  }
  if (/\bTODO\b/.test(text)) fail(name, 'prints TODO');
  if (/!(?!\[)/.test(text.replace(/\[[^\]]*\]\([^)]*\)/g, ''))) fail(name, 'exclamation mark');
  const dollar = text.match(/\$\s?\d/);
  if (dollar) fail(name, 'a price: prices are on /savers and nowhere else');
  for (const [pattern, what] of INTERNAL) if (pattern.test(text)) fail(name, `uses ${what}, an internal term`);
  const client = namesClient(text);
  if (client) fail(name, `names a client from clients/${client.file}. The name is not printed here`);
}

/* ---------- The blog's feed (/rss.xml) ---------- */
// Each post in full, so the page rules for words, prices and clients apply here too.
{
  const file = join(dist, 'rss.xml');
  if (existsSync(file)) {
    let text = readFileSync(file, 'utf8')
      .replace(/<!\[CDATA\[|\]\]>/g, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&lt;[^&]*?&gt;/g, ' ')
      .replace(/&(amp|quot|#39|apos);/g, ' ');
    for (const line of APPROVED) text = text.split(line).join(' ');
    for (const word of BANNED) {
      const m = text.match(word);
      if (m) fail('rss.xml', `banned word "${m[0]}"`);
    }
    if (/\bTODO\b/.test(text)) fail('rss.xml', 'prints TODO');
    if (text.includes('!')) fail('rss.xml', 'exclamation mark');
    if (/\$\s?\d/.test(text)) fail('rss.xml', 'a price: prices are on /savers and nowhere else');
    if (/\p{Extended_Pictographic}/u.test(text.replace(/[©®™]/g, ''))) fail('rss.xml', 'emoji');
    const client = namesClient(text);
    if (client) fail('rss.xml', `names a client from clients/${client.file}. The name is not printed here`);
  }
}

/* ---------- Cases ---------- */
// The twelve cases were taken off the site on 15 December 2026: they were shown as real client work with no record
// that they are. While none is published, no page is built for one and nothing links to /cases.
if (cases.length === 0) {
  for (const built of ['cases', 'cases.html']) {
    if (existsSync(join(dist, built))) fail(built, 'a cases page is built, but no case is published');
  }
  for (const file of walk(dist, '.html')) {
    if (/href="\/cases(?:[/?#"])/.test(readFileSync(file, 'utf8'))) fail(relative(dist, file).replace(/\\/g, '/'), 'links to /cases, but no case is published');
  }
  for (const name of ['sitemap.xml', 'llms.txt', 'llms-full.txt']) {
    const file = join(dist, name);
    if (existsSync(file) && /\/cases\b/.test(readFileSync(file, 'utf8'))) fail(name, 'lists /cases, but no case is published');
  }
}

/* ---------- Config ---------- */

for (const [key, value] of Object.entries(site)) {
  if (value === 'TODO') warnings.push(`site.json: "${key}" is still TODO. Whatever needs it is left off the page.`);
}

for (const w of warnings) console.warn(`warn  ${w}`);
if (failures.length) {
  for (const f of [...new Set(failures)]) console.error(`FAIL  ${f}`);
  console.error(`\n${new Set(failures).size} problem(s).`);
  process.exit(1);
}
console.log(`check passed: ${walk(dist, '.html').length} pages, ${walk(dist, '.css').length} stylesheets.`);
