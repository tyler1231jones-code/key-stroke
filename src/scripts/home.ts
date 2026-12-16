// The homepage. HTML first: every section is already in its resting state.
// This script lets the sections below the hero arrive as they are reached and
// keeps the live figures current. The hero's glass is started by the page
// itself (src/glass/boot.ts).
import { ScrollTrigger, initSmooth } from './motion';
import { refreshFigures } from './live';
import { initSite } from './site';
import { initDemos } from './demos';

/* ---------- Boot ---------- */
function boot(): void {
  refreshFigures();
  initSmooth();
  initDemos();
  initSite();
  document.documentElement.classList.add('run');

  // Fonts change section heights; refresh once they are in.
  document.fonts.ready.then(() => ScrollTrigger.refresh());
}

boot();
