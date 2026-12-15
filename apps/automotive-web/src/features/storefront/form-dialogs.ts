// Enhance existing SSR controls in place. Keep their values, handlers and submission keys.
function formDialog(trigger: HTMLElement, title: string, ...content: HTMLElement[]) {
  const dialog = document.createElement("dialog");
  dialog.className = "stitch-form-dialog";
  dialog.setAttribute("aria-label", title);
  const header = document.createElement("header");
  const heading = document.createElement("h2");
  heading.textContent = title;
  const close = document.createElement("button");
  close.type = "button";
  close.ariaLabel = "Fechar";
  close.textContent = "×";
  close.addEventListener("click", () => dialog.close());
  header.append(heading, close);
  dialog.append(header, ...content);
  document.body.append(dialog);
  trigger.setAttribute("aria-haspopup", "dialog");
  const open = () => {
    if (dialog.open) return;
    dialog.showModal();
    dialog.scrollTop = 0;
  };
  trigger.addEventListener("click", event => {
    event.preventDefault();
    open();
  });
  dialog.addEventListener("close", () => trigger.focus({ preventScroll: true }));
  dialog.addEventListener("click", event => {
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
  });
  return open;
}

function action(text: string) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "market-button";
  button.textContent = text;
  return button;
}

export function setupFormDialogs(signal: AbortSignal) {
  const search = document.querySelector<HTMLElement>(".stitch-search");
  const actions = document.querySelector("#veiculos .stock-actions");
  if (search && actions) {
    const button = action("Busca rápida");
    actions.prepend(button);
    search.remove();
    button.classList.add("stitch-search-button");
    formDialog(button, "Buscar veículos", ...search.querySelectorAll<HTMLElement>(":scope > :not(summary)"));
  }

  const detail = document.querySelector<HTMLElement>("#interesse .interest-section");
  const interest = document.querySelector<HTMLElement>(".detail-actions a[href='#interesse']");
  if (detail && interest) {
    const open = formDialog(interest, "Tenho interesse neste veículo", detail);
    const readHash = () => { if (location.hash === "#interesse") open(); };
    window.addEventListener("hashchange", readHash, { signal });
    readHash();
  }

  for (const section of document.querySelectorAll<HTMLElement>(".arrival-content .interest-section")) {
    const button = action("Tenho interesse");
    const title = section.querySelector("h2")!.textContent!;
    button.ariaLabel = title;
    section.before(button);
    const open = formDialog(button, title, section);
    const id = button.closest("article")?.id;
    if (id && location.hash === "#" + id) open();
  }
}
