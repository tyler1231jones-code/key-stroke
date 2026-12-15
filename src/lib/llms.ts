// /llms.txt and /llms-full.txt: the site in plain Markdown for AI tools
// (the llms.txt proposal, llmstxt.org). Written at build from the same
// content files as the pages, so they never drift from the site.
//
// Rules this file keeps:
//   - Nothing still marked demo is described: the cases, the crew, the counter
//     figures and the sample report stay out until the principals mark them
//     real. With no case published there is no "Case studies" section at all.
//   - No prices. The published ones (the retainer plans and the website
//     builds) are on /savers; these files point there.
//   - Contact details, location and service area appear only once they are
//     set in site.json.
import casesJson from '../content/cases.json';
import { site, services, products, has, serviceHref, type Service } from './data';
import { abs, faqsFor } from './seo';
import { num, sentenceCase } from './format';
import { products as catalogue, productHref, practiceOf, practiceLabel } from './catalogue';
import { people, person, postHref, categoryLabel, type Post } from './blog';
import { dateLong } from './format';

const realCases = casesJson.filter((c) => !c.demo);
const serviceName = (id: string) => services.find((s) => s.id === id)?.name ?? '';
const caseUrl = (id: string) => abs(`/cases/${id}`);
const figure = (f: { value: number; unit: string }) => `${num(f.value)} ${f.unit}`;

function facts(): string[] {
  return [
    `- Services: ${services.map((s) => s.name).join('; ')}.`,
    `- ${products.audit.free} ${products.audit.lead}`,
    `- ${products.quoteLine} Published prices: ${abs('/savers')}`,
    `- Website: ${abs('/')}`,
    ...(has('email') ? [`- Email: ${site.email}`] : []),
    ...(has('location') ? [`- Based in: ${[site.location, site.region].filter(Boolean).join(', ')}, Australia`] : []),
    ...(has('serviceArea') ? [`- Serves: ${site.serviceArea}`] : []),
    `- Founders: ${people.map((p) => `${p.name} (${p.role.toLowerCase()})`).join(' and ')}. ${abs('/about')}`,
  ];
}

const byline = (p: Post) => `${person(p.data.author).name}, ${dateLong(p.data.date)}${p.data.updated ? `, updated ${dateLong(p.data.updated)}` : ''}`;

/** A post's Markdown, as written, without the HTML wrappers some blocks use. */
const bodyOf = (p: Post) => (p.body ?? '').replace(/<\/?[a-z][^>]*>/gi, '').replace(/\n{3,}/g, '\n\n').trim();

const head = () => [`# ${site.name}`, '', `> ${site.origin} ${site.description}`, '', ...facts()];

/** /llms.txt: what the site is, and where each thing is explained. */
export function llmsIndex(blog: Post[] = []): string {
  return [
    ...head(),
    '',
    '## Services',
    '',
    ...services.map((s) => `- [${s.name}](${abs(serviceHref(s))}): ${s.line} ${s.what}`),
    '',
    '## Products',
    '',
    `- [All products](${abs('/products')}): everything we build, and what each one solves. Each is quoted once scoped; the website builds have fixed prices.`,
    ...catalogue.map((p) => `- [${p.name}](${abs(productHref(p))}): ${p.headline} ${p.whatWeBuild}`),
    '',
    '## Getting started',
    '',
    `- [Book a free consultation](${abs('/contact')}): tell us what you need help with. ${products.audit.free}`,
    `- [${products.audit.name}](${abs('/audit')}): ${products.audit.what}`,
    `- [Keystroke Savers and prices](${abs('/savers')}): ${products.savers.what} The page lists every published price.`,
    `- [Tell us what you need](${abs('/quiz')}): type what you want done and get a suggestion of which product to start with. The nine-question quiz is at ${abs('/quiz/classic')}.`,
    '',
    // The cases while one is published; with none there is no /cases to point to.
    ...(realCases.length
      ? [
          '## Case studies',
          '',
          `- [All cases](${abs('/cases')}): what was built for each business, and what it changed.`,
          ...realCases.map((c) => `- [${sentenceCase(c.headline)}](${caseUrl(c.id)}): ${c.descriptor}. ${c.summary} Before: ${figure(c.before)}. After: ${figure(c.after)}.`),
          '',
        ]
      : []),
    ...(blog.length
      ? [
          '## Blog',
          '',
          `- [All posts](${abs('/blog')}): guides, news and notes from the work. Feed: ${abs('/rss.xml')}`,
          ...blog.map((p) => `- [${p.data.title}](${abs(postHref(p))}): ${p.data.description} (${categoryLabel(p.data.category)}, ${byline(p)})`),
          '',
        ]
      : []),
    '## Optional',
    '',
    `- [Everything in one file](${abs('/llms-full.txt')}): every service, its products and questions, the audit${realCases.length ? ', Savers and each case' : ' and Savers'} in full.`,
    `- [About us](${abs('/about')}): the two founders, who are KEYSTROKE.`,
    `- [How we count keystrokes](${abs('/counting')}): the published counting method.`,
    `- [Privacy policy](${abs('/privacy')})`,
    `- [Website terms of use](${abs('/terms')})`,
    `- [Security and build standard](${abs('/security')}): how we protect client data and access, how we build and check work, and what we do not claim.`,
    `- [AI use policy](${abs('/ai')}): which AI tools we use, what goes into them, who checks what they produce, what we tell people, and what happens when AI gets something wrong.`,
    `- [Client terms of engagement, v1.6](${abs('/legal/client-terms-v1.6.pdf')}): the contract for paid work.`,
    '',
  ].join('\n');
}

function qa(page: string): string[] {
  const list = faqsFor(page);
  return list.length ? ['', '### Questions people ask', '', ...list.flatMap((f) => [`**${f.q}**`, f.a, ''])] : [];
}

function serviceFull(s: Service): string[] {
  return [
    `## ${s.name}`,
    '',
    `${abs(serviceHref(s))}`,
    '',
    `${s.line} ${s.what}`,
    '',
    '### What we offer',
    '',
    ...s.products.map((p) => `- ${p.name}: ${p.line}`),
    ...qa(s.id),
    '',
  ];
}

/** /llms-full.txt: the substance of every public page that is real, in one file. */
export function llmsFull(blog: Post[] = []): string {
  const audit = products.audit;
  const savers = products.savers;
  return [
    ...head(),
    '',
    ...services.flatMap(serviceFull),
    '## Products',
    '',
    `${abs('/products')}. Each is quoted once scoped, apart from the website builds, which have fixed prices.`,
    '',
    ...catalogue.flatMap((p) => [
      `### ${p.name}`,
      '',
      `${abs(productHref(p))} (${practiceLabel(practiceOf(p))})`,
      '',
      `The problem: ${p.headline}`,
      `What we build: ${p.whatWeBuild}`,
      `Who it is for: ${p.forWho}`,
      `What you receive: ${p.deliverable}`,
      `Tools: ${p.tools.join(' / ')}`,
      ...(p.worksWith.trim() ? [`Works with: ${p.worksWith}`] : []),
      '',
    ]),
    `## ${audit.name}`,
    '',
    abs('/audit'),
    '',
    audit.what,
    '',
    `${audit.free} ${audit.lead} The report takes ${audit.delivery}.`,
    '',
    '### How it works',
    '',
    ...audit.steps.map((step, i) => `${i + 1}. ${step.title} ${step.text}`),
    ...qa('audit'),
    '',
    '## Keystroke Savers',
    '',
    abs('/savers'),
    '',
    savers.what,
    '',
    'Every plan includes:',
    '',
    ...savers.includes.map((line) => `- ${line}`),
    `- A reply within ${savers.response}`,
    '',
    ...savers.rules.filter((line) => !line.includes('$')).map((line) => `- ${line}`),
    '',
    savers.scope,
    '',
    `Prices for the Keystroke Savers plans, hosting and maintenance, and the website builds are published at ${abs('/savers')}.`,
    ...qa('savers'),
    '',
    ...(realCases.length
      ? [
          '## Case studies',
          '',
          ...realCases.flatMap((c) => [
            `### ${sentenceCase(c.headline)}`,
            '',
            caseUrl(c.id),
            '',
            `${c.descriptor}. Service: ${serviceName(c.service)}.`,
            '',
            `What was wrong: ${c.wrong}`,
            '',
            `What we built: ${c.built}`,
            '',
            `Before: ${figure(c.before)}. ${c.before.note}`,
            `After: ${figure(c.after)}. ${c.after.note}`,
            '',
          ]),
        ]
      : []),
    ...(blog.length
      ? [
          '## Blog',
          '',
          `${abs('/blog')}. Feed: ${abs('/rss.xml')}`,
          '',
          ...blog.flatMap((p) => [`### ${p.data.title}`, '', abs(postHref(p)), '', `${categoryLabel(p.data.category)}. By ${byline(p)}.`, '', bodyOf(p), '']),
        ]
      : []),
    '## Who we are',
    '',
    ...people.map((p) => `- ${p.name}, ${p.founder ? 'co-founder and ' : ''}${p.role.toLowerCase()}. ${p.line}`),
    `- More: ${abs('/about')}`,
    '',
    '## Contact',
    '',
    `Book a free consultation: ${abs('/contact')}`,
    ...(has('email') ? [`Email: ${site.email}`] : []),
    '',
  ].join('\n');
}
