// The homepage hero. This much is in the homepage's own script. It waits for
// the first paint, so the copy is on screen before anything else is fetched,
// then loads the glass as its own chunk.
export function bootGlass(): void {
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
