import { setupFormDialogs } from "./form-dialogs";

import { onPage } from "../../scripts/page";

const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const duration = (token: string) => reduced.matches ? 0 :
  parseFloat(getComputedStyle(document.body).getPropertyValue(token));

onPage((signal) => {
  const filters = document.querySelector<HTMLFormElement>("#inventory-filters");
  if (filters) {
    const chips = document.createElement("nav");
    chips.className = "filter-chips";
    chips.ariaLabel = "Filtros ativos";
    for (const field of filters.querySelectorAll<HTMLInputElement | HTMLSelectElement>("input, select")) {
      if (!field.value || field.type === "hidden") continue;
      const value = field instanceof HTMLSelectElement ? field.selectedOptions[0].text : field.value;
      const label = field.labels?.[0]?.firstChild?.textContent;
      const url = new URL(location.href);
      url.searchParams.delete(field.name);
      url.searchParams.delete("page");
      url.hash = "veiculos";
      const link = document.createElement("a");
      link.href = url.href;
      link.textContent = label + " · " + value + " ×";
      link.ariaLabel = "Remover filtro " + label + " " + value;
      chips.append(link);
    }
    if (chips.childElementCount) document.querySelector(".market-results")?.after(chips);
    const results = document.querySelector(".market-results-grid");
    filters.addEventListener("submit", () => results?.setAttribute("aria-busy", "true"));
    window.addEventListener("pageshow", () => results?.removeAttribute("aria-busy"), { signal });
  }

  setupFormDialogs(signal);

  const gallery = document.querySelector("[data-gallery]");
  if (gallery) {
    for (const image of gallery.querySelectorAll("[data-photo]")) {
      image.addEventListener("load", () => image.animate(
        [{ opacity: .45 }, { opacity: 1 }], duration("--normal")
      ));
    }
  }

  if (!reduced.matches) {
    const observer = new IntersectionObserver(entries => {
      for (const { target, isIntersecting } of entries) {
        if (!isIntersecting) continue;
        observer.unobserve(target);
        target.animate([{ opacity: .6, transform: "translateY(8px)" }, { opacity: 1, transform: "none" }],
          { duration: duration("--reveal"), easing: "ease-out" });
      }
    });
    signal.addEventListener("abort", () => observer.disconnect(), { once: true });
    for (const section of document.querySelectorAll(".market-section, .market-lower > section, .video-card, .arrival-item")) {
      if (section.getBoundingClientRect().top >= innerHeight) observer.observe(section);
    }
  }
});
