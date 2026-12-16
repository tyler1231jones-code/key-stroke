// The wake (src/wake/engine.ts): the keyboard the pointer lights, a faint
// trail over the page. It is its own chunk, not fetched until a mouse first
// moves, so it costs the page nothing to load. The homepage hero has its own
// glass trail (src/glass/), and the wake stays out of it.
//
// It is for a mouse only: a touch screen has no pointer to follow. With
// reduced motion there is no wake at all, nor on a client's working page (an
// onboarding form), nor on a light page, where added light would not show.
const root = document.documentElement;
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const mouse = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
const off = root.dataset.page === 'onboard' || root.dataset.theme === 'light';

if (!reduced && mouse && !off) {
  let started = false;
  const start = (first?: PointerEvent) => {
    if (started) return;
    started = true;
    window.removeEventListener('pointermove', onMove);
    import('../wake/engine').then((m) => m.startWake(first)).catch(() => {});
  };
  const onMove = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') start(e);
  };
  window.addEventListener('pointermove', onMove, { passive: true });
}
