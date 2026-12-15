// node tools/legal-from-md.mjs "<source>.md" --doc=<key> [--check | --write] [--effective="15 December 2026"]
//
// Turns a policy-pack source (Markdown with YAML front matter, the files the
// policy project renders to PDF with its render.py) into one entry of
// src/content/legal.json, the text src/components/LegalDoc.astro shows on
// /privacy, /terms, /security and /ai.
//
//   (no flag)  prints the entry
//   --check    compares it with the entry already in legal.json under --doc
//              and lists every difference; exits 1 if there is one
//   --write    puts it into legal.json under --doc, in place of the entry
//              there or, for a new key, after the others
//
// Nothing is written while anything below is refused.
//
// How a source maps onto an entry:
//   title                        title
//   version (front matter)       version, such as "1.4". The Version meta line,
//                                with its date and any "draft", is not used
//   meta Effective "30 Nov 2026" effective "30 November 2026". A source whose
//                                Effective is not a date ("On approval") is
//                                refused unless --effective gives the date
//   meta Status                  nothing: a public page shows no status. A
//                                draft is converted, with a warning
//   meta Entity, ABN             nothing: the page prints them from "legal" in
//                                site.json. They are checked against it
//   meta Audience                must be Public, or the source is refused
//   kicker, subtitle, code, short  nothing
//   first paragraph              lede
//   paragraphs before section 01 intro, one string each
//   "## 01 Heading"              a section, { "h": "Heading" }. The page
//                                numbers sections by position, so the numbers
//                                must run 01, 02, 03 and so on
//   a paragraph                  { "p": ... }, its lines joined with spaces
//   "- " lines                   { "ul": [...] }, one string an item. A
//                                numbered list ("1. ") becomes the same plain
//                                list, in order, with a warning: the page has
//                                one kind of list
//   a table                      { "table": { "head": [...], "rows": [[...]] } }
//   **bold** and [text](/link)   kept as written: LegalDoc renders both. Not in
//                                a table's header or first column, which it
//                                prints as they are
//   name@key-stroke.com.au       the general address, legal.generalEmail in
//                                site.json: since 2 December 2026 the site and
//                                the legal pages give that address
//
// Refused, because the page cannot show it or it must never be published:
// "###" clause headings, unnumbered sections, lists inside lists, "> "
// callouts, [[drafting notes]], [PLACEHOLDER] chips, images, code,
// emphasis other than **bold**, and links that are not /..., https:// or
// mailto:.
//
// A policy named with its code, such as "Security and Build Standard
// (KS-POL-05)", stays as written here. LegalDoc links it to its page when it
// renders the text.
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const legalFile = join(root, 'src', 'content', 'legal.json');
const site = JSON.parse(readFileSync(join(root, 'src', 'content', 'site.json'), 'utf8'));

const args = process.argv.slice(2);
const option = (name) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const source = args.find((a) => !a.startsWith('--'));
const doc = option('doc');
const mode = args.includes('--write') ? 'write' : args.includes('--check') ? 'check' : 'print';
if (!source || !doc || !/^[a-z]+$/.test(doc)) {
  console.error('usage: node tools/legal-from-md.mjs "<source>.md" --doc=<key> [--check | --write] [--effective="15 December 2026"]');
  process.exit(2);
}

const refused = [];
const warnings = [];
const refuse = (what) => refused.push(what);
const general = site.legal.generalEmail;
const swapped = new Set();

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** "30 Nov 2026" or "30 November 2026" as "30 November 2026"; null when it is not a date. */
function longDate(value) {
  const m = String(value ?? '').trim().match(/^(\d{1,2}) ([A-Za-z]{3,9})\.? (\d{4})$/);
  if (!m) return null;
  const month = MONTHS.find((name) => name.toLowerCase().startsWith(m[2].toLowerCase()) && (m[2].length === 3 || name.toLowerCase() === m[2].toLowerCase()));
  return month ? `${Number(m[1])} ${month} ${m[3]}` : null;
}

/* ---------- Front matter ---------- */

const text = readFileSync(source, 'utf8').replace(/^﻿/, '').replace(/\r\n?/g, '\n');
const fm = text.match(/^---\n([\s\S]*?)\n---\n/);
if (!fm) {
  console.error(`${source}: no front matter between --- lines at the top.`);
  process.exit(1);
}
const unquote = (s) => s.trim().replace(/^"(.*)"$/, '$1').replace(/^'(.*)'$/, '$1');
const front = {};
const meta = {};
let inMeta = false;
for (const line of fm[1].split('\n')) {
  if (!line.trim()) continue;
  const item = line.match(/^\s+-\s*\[\s*([^,\]]+?)\s*,\s*(.+?)\s*\]\s*$/);
  if (inMeta && item) {
    meta[item[1]] = unquote(item[2]);
    continue;
  }
  const pair = line.match(/^([A-Za-z_]+):\s*(.*)$/);
  if (pair) {
    inMeta = pair[1] === 'meta' && pair[2] === '';
    if (!inMeta) front[pair[1]] = unquote(pair[2]);
    continue;
  }
  refuse(`front matter line not understood: "${line}"`);
}

const title = front.title;
if (!title) refuse('the front matter has no title');

const version = front.version ?? meta.Version?.match(/^\d+(?:\.\d+)*/)?.[0];
if (!version || !/^\d+(?:\.\d+)*$/.test(version)) refuse(`the version is not a number such as 1.4: "${front.version ?? meta.Version}"`);

const effective = option('effective') ?? longDate(meta.Effective);
if (!effective) refuse(`Effective is "${meta.Effective}", not a date. Give the date with --effective="15 December 2026"`);
else if (!longDate(effective)) refuse(`--effective="${effective}" is not a date such as 15 December 2026`);

if ((meta.Audience ?? '').toLowerCase() !== 'public') refuse(`Audience is "${meta.Audience}": only a public document goes on the site`);
if (/draft/i.test(`${meta.Status ?? ''} ${meta.Version ?? ''} ${front.version ?? ''}`)) {
  warnings.push(`the source is marked draft (${[meta.Status && `Status "${meta.Status}"`, meta.Version && `Version "${meta.Version}"`].filter(Boolean).join(', ') || `version "${front.version}"`}). The page shows no status.`);
}

const entity = site.legal.entity && site.legal.entity !== 'TODO' ? `${site.legal.entity} trading as Keystroke` : null;
if (meta.Entity && entity && meta.Entity !== entity) warnings.push(`Entity is "${meta.Entity}"; the page prints "${entity}" from site.json`);
if (meta.ABN && site.legal.abn && meta.ABN !== site.legal.abn) warnings.push(`ABN is "${meta.ABN}"; the page prints "${site.legal.abn}" from site.json`);

/* ---------- Inline text ---------- */

function inline(s, where, plain = false) {
  s = s.replace(/\b[A-Za-z0-9._%+-]+@key-stroke\.com\.au\b/g, (address) => {
    if (address !== general) swapped.add(address);
    return general;
  });
  const quote = `"${s.slice(0, 70)}${s.length > 70 ? '…' : ''}"`;
  if (/\[\[/.test(s)) refuse(`${where}: a drafting note [[...]], which never goes on the site: ${quote}`);
  if (/!\[/.test(s)) refuse(`${where}: an image: ${quote}`);
  if (/`/.test(s)) refuse(`${where}: code in backticks: ${quote}`);
  const links = [...s.matchAll(/\[([^\]]+)\]\(([^)\s]*)\)/g)];
  for (const [, , href] of links) {
    if (!/^(\/|https:\/\/|mailto:)/.test(href)) refuse(`${where}: a link to "${href}", which is not /..., https:// or mailto:`);
  }
  const rest = s.replace(/\[([^\]]+)\]\(([^)\s]*)\)/g, '$1');
  if (/\[[A-Z0-9][A-Z0-9 ,.'’&/-]*\]/.test(rest)) refuse(`${where}: a [PLACEHOLDER] still to be filled in: ${quote}`);
  const noBold = rest.replace(/\*\*[^*]+?\*\*/g, '');
  if (/\*/.test(noBold) || /(^|[\s(])_[^_\s][^_]*_(?=[\s).,;:]|$)/.test(noBold)) refuse(`${where}: emphasis other than **bold**, which the page cannot show: ${quote}`);
  if (plain && (links.length || /\*\*/.test(s))) refuse(`${where}: bold or a link in a table's header or first column, which the page prints as written: ${quote}`);
  return s;
}

/* ---------- Blocks ---------- */

function cellsOf(line) {
  let s = line.trim();
  if (s.startsWith('|')) s = s.slice(1);
  if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1);
  return s.split(/(?<!\\)\|/).map((cell) => cell.trim().replace(/\\\|/g, '|'));
}

function block(lines, where) {
  const first = lines[0];
  if (lines.every((l) => /^\s*\|/.test(l))) {
    const [head, rule, ...rows] = lines;
    if (!rule || !/^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/.test(rule)) refuse(`${where}: a table with no |---| line under its header`);
    const h = cellsOf(head);
    const r = rows.map(cellsOf);
    r.forEach((row, i) => {
      if (row.length !== h.length) refuse(`${where}: table row ${i + 1} has ${row.length} cells; the header has ${h.length}`);
    });
    return {
      table: {
        head: h.map((cell) => inline(cell, `${where}, table header`, true)),
        rows: r.map((row) => row.map((cell, n) => inline(cell, `${where}, table`, n === 0))),
      },
    };
  }
  if (/^>/.test(first)) {
    refuse(`${where}: a "> " callout, which the page cannot show`);
    return { p: '' };
  }
  if (/^([-*+]|\d+[.)])\s/.test(first)) {
    // The page has one kind of list. A numbered list is shown as a plain one, as /security showed its first
    // section before this script existed; the order of the items is kept.
    if (/^\d/.test(first)) warnings.push(`${where}: a numbered list, shown as a plain list in the same order`);
    const items = [];
    for (const line of lines) {
      const item = line.match(/^(?:[-*+]|\d+[.)])\s+(.*)$/);
      if (item) items.push(item[1].trim());
      else if (/^\s+([-*+]|\d+[.)])\s/.test(line)) refuse(`${where}: a list inside a list, which the page cannot show`);
      else items[items.length - 1] += ` ${line.trim()}`; // a line that carries on the item above
    }
    return { ul: items.map((item) => inline(item, where)) };
  }
  if (lines.some((l) => /^\s*([-*+]|\d+[.)])\s/.test(l) || /^\s*\|/.test(l))) refuse(`${where}: a paragraph run into a list or a table with no blank line between`);
  return { p: inline(lines.map((l) => l.trim()).join(' '), where) };
}

/* ---------- Body ---------- */

const before = [];
const sections = [];
let section = null;
let buffer = [];
const flush = () => {
  if (!buffer.length) return;
  const where = section ? `section ${section.label}` : 'the opening';
  const b = block(buffer, where);
  const into = section ? section.blocks : before;
  // A blank line between two items is still one list.
  if (b.ul && into.at(-1)?.ul) into.at(-1).ul.push(...b.ul);
  else into.push(b);
  buffer = [];
};
for (const line of text.slice(fm[0].length).split('\n')) {
  const heading = line.match(/^(#{1,6})\s+(.*?)\s*#*\s*$/);
  if (heading) {
    flush();
    if (heading[1] !== '##') {
      refuse(`"${line}": only "## " section headings can be shown`);
      continue;
    }
    const numbered = heading[2].match(/^(\d{1,2})\s+(.+)$/);
    if (!numbered) refuse(`"${line}": a section with no number; the page numbers every section`);
    section = { n: numbered ? Number(numbered[1]) : null, label: numbered ? numbered[1] : heading[2], h: (numbered ? numbered[2] : heading[2]).trim(), blocks: [] };
    sections.push(section);
    continue;
  }
  if (line.trim() === '') flush();
  else buffer.push(line);
}
flush();

sections.forEach((s, i) => {
  if (s.n !== null && s.n !== i + 1) refuse(`section "${s.label} ${s.h}" is number ${i + 1} in order; the page would print ${i + 1}.`);
  if (!s.blocks.length) refuse(`section "${s.label} ${s.h}" is empty`);
});
if (!sections.length) refuse('no "## 01 ..." sections');
if (before.some((b) => !('p' in b))) refuse('the opening, before section 01, may hold paragraphs only');
if (!before.length) refuse('no opening paragraph for the lede');

const entry = {
  title,
  version,
  effective,
  lede: before[0]?.p,
  sections: sections.map(({ h, blocks }) => ({ h, blocks })),
  intro: before.slice(1).map((b) => b.p),
};

/* ---------- Result ---------- */

for (const w of warnings) console.warn(`warn  ${w}`);
for (const address of swapped) console.warn(`note  ${address} is given as ${general}, the address the legal pages use`);
if (refused.length) {
  for (const r of refused) console.error(`REFUSED  ${r}`);
  console.error(`\n${refused.length} problem(s) in ${source}. Nothing was written.`);
  process.exit(1);
}

/** Every place two values differ, as "path: was / now". */
function differences(a, b, path = doc, out = []) {
  if (isDeepStrictEqual(a, b)) return out;
  if (a && b && typeof a === 'object' && typeof b === 'object' && Array.isArray(a) === Array.isArray(b)) {
    for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) differences(a[key], b[key], Array.isArray(a) ? `${path}[${key}]` : `${path}.${key}`, out);
    return out;
  }
  const show = (v) => (v === undefined ? '(none)' : JSON.stringify(v).slice(0, 160));
  out.push(`${path}\n    legal.json: ${show(a)}\n    source:     ${show(b)}`);
  return out;
}

const raw = readFileSync(legalFile, 'utf8');
const legal = JSON.parse(raw);

if (mode === 'print') {
  console.log(JSON.stringify(entry, null, 2));
} else if (mode === 'check') {
  if (!legal[doc]) {
    console.error(`legal.json has no "${doc}" entry to compare with.`);
    process.exit(1);
  }
  const diff = differences(legal[doc], entry);
  if (diff.length) {
    for (const d of diff) console.log(`DIFFERS  ${d}`);
    console.log(`\n${diff.length} difference(s) between legal.json "${doc}" and ${source}.`);
    process.exit(1);
  }
  console.log(`legal.json "${doc}" is exactly what ${source} gives (${entry.sections.length} sections).`);
} else {
  const changed = legal[doc] ? differences(legal[doc], entry).length : null;
  legal[doc] = entry;
  const eol = raw.includes('\r\n') ? '\r\n' : '\n';
  let out = JSON.stringify(legal, null, 2);
  if (/\n$/.test(raw)) out += '\n';
  writeFileSync(legalFile, eol === '\n' ? out : out.replace(/\n/g, eol));
  console.log(changed === null ? `Added "${doc}" to legal.json: version ${version}, effective ${effective}, ${entry.sections.length} sections.` : `Wrote "${doc}" in legal.json: version ${version}, effective ${effective}, ${entry.sections.length} sections, ${changed} place(s) changed.`);
}
