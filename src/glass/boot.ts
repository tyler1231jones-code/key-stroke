// Version B's hero (docs/ab-homepage.md). This much is in the homepage's own
// script on both versions; it does nothing unless the page is showing B
// (html[data-ab="b"]). Under B it waits for the first paint, so the copy is on
// screen before anything else is fetched, then loads the glass as its own
// chunk. Under A nothing of version B is fetched: not the chunk, not the
// footage, not the poster.
export function bootGlass(): void {
  if (document.documentElement.dataset.ab !== 'b') return;
  const section = document.getElementById('hero-b');
  if (!section) return;
  const start = () =>
    import('./hero')
      .then((m) => m.startGlass(section))
      .catch((err) => {
        // The chunk did not arrive: the poster and a soft shade behind the copy (home-b.css, .hb-flat) stand in.
        console.warn('Hero glass unavailable; showing the poster.', err);
        section.classList.add('hb-flat');
        section.dataset.glass = 'flat';
      });
  requestAnimationFrame(() => setTimeout(start, 0));
}
