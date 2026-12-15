// Bundled scripts run once. Each Astro swap supplies a new body, including on Back.
export function onPage(setup: (signal: AbortSignal) => void) {
  const initialized = new WeakSet<HTMLElement>();
  const mount = () => {
    if (initialized.has(document.body)) return;
    initialized.add(document.body);
    const controller = new AbortController();
    document.addEventListener("astro:before-swap", () => controller.abort(), { once: true });
    setup(controller.signal);
  };
  document.addEventListener("astro:page-load", mount);
  mount();
}
