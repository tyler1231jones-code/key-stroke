// The products the one-box quiz can recommend: every live product in the
// catalogue (src/content/catalogue.json), the same list the products pages
// show. This file is the quiz's allow-list. A product id the model returns
// that is not here is dropped.
//
// Two views of each product:
//   - forModel: what the model is told. Name, what it fixes, what we build,
//     the tools and the systems it needs. Never a price, never `forWho` (which
//     names business sizes), never internal fields.
//   - forPage: what the page is sent. Name, link, service and loop. Never a
//     price: a result shows none, and every product on it says "Quoted once
//     scoped" (QUOTED_ONCE_SCOPED, src/quiz/limits.ts). The model never writes
//     a price either.
import { products, practiceOf, productHref, type Product } from '../lib/catalogue';
import { services } from '../lib/data';

/** The "What do you need help with?" values on the enquiry form, in its order. */
export const SERVICE_AREAS: string[] = [...services.map((s) => s.name), 'Not sure yet'];

/** Crew products keep the line the products pages give them. */
const NOT_A_PERSON = 'Not a person.';

export interface ProductForPage {
  id: string;
  name: string;
  href: string;
  service: string;
  /** The loop beside it on the result (/js/keystroke-anim.js). */
  animation: string;
  notAPerson: boolean;
}

const serviceName = (p: Product): string => services.find((s) => s.practice === p.practice)?.name ?? practiceOf(p).name;

/** The live products, by catalogue id. */
const byId = new Map<string, Product>(products.map((p) => [p.id, p]));

export const PRODUCT_IDS: string[] = products.map((p) => p.id);

export const isProductId = (id: unknown): id is string => typeof id === 'string' && byId.has(id);

export function forPage(id: string): ProductForPage | null {
  const p = byId.get(id);
  if (!p) return null;
  return {
    id: p.id,
    name: p.name,
    href: productHref(p),
    service: serviceName(p),
    animation: p.animation,
    notAPerson: p.whatWeBuild.includes(NOT_A_PERSON),
  };
}

/** The product list as the model reads it. No prices, no sizes, no internal fields. */
export function productListForModel(): string {
  return products
    .map((p) => {
      const what = p.whatWeBuild.replace(NOT_A_PERSON, '').trim();
      const needs = p.worksWith.trim() ? ` Needs: ${p.worksWith.trim()}.` : '';
      return `- ${p.id} | ${p.name} | service: ${serviceName(p)}\n  Fixes: ${p.headline}\n  What we build: ${what}\n  Tools: ${p.tools.join(', ')}.${needs}`;
    })
    .join('\n');
}
