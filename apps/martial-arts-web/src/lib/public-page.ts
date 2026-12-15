// Astro keeps bundled modules alive across public page swaps.
export function onPublicPage(setup: (signal: AbortSignal) => void) {
  const seen = new WeakSet<HTMLElement>();
  const mount = () => {
    if (seen.has(document.body)) return;
    seen.add(document.body);
    const controller = new AbortController();
    document.addEventListener('astro:before-swap', () => controller.abort(), { once: true });
    setup(controller.signal);
  };
  document.addEventListener('astro:page-load', mount);
  mount();
}
