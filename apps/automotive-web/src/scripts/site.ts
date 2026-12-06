import { visitDateBounds, visitTimesForDate, type VisitTimeRules } from "../features/catalog/visit-times";
export {};

const themeToggle = document.querySelector<HTMLButtonElement>(".market-theme-toggle");
if (themeToggle) {
  const root = document.documentElement;
  const updateToggle = () => themeToggle.setAttribute("aria-pressed", String(root.dataset.publicTheme === "dark"));
  updateToggle();
  themeToggle.hidden = false;
  themeToggle.addEventListener("click", () => {
    const dark = root.dataset.publicTheme !== "dark";
    if (dark) root.dataset.publicTheme = "dark";
    else delete root.dataset.publicTheme;
    updateToggle();
    try { localStorage.setItem("guara-public-theme", dark ? "dark" : "light"); } catch {}
  });
}

const menuToggle = document.querySelector<HTMLButtonElement>(".menu-toggle");
const primaryNavigation = document.querySelector<HTMLElement>("#primary-navigation");
const desktopViewport = window.matchMedia("(min-width: 761px)");

function setMenuOpen(isOpen: boolean): void {
  if (!menuToggle || !primaryNavigation) return;

  menuToggle.setAttribute("aria-expanded", String(isOpen));
  menuToggle.setAttribute(
    "aria-label",
    isOpen ? "Fechar menu de navegação" : "Abrir menu de navegação",
  );
  primaryNavigation.classList.toggle("is-open", isOpen);
}

if (menuToggle && primaryNavigation) {
  menuToggle.addEventListener("click", () => {
    const isOpen = menuToggle.getAttribute("aria-expanded") === "true";
    setMenuOpen(!isOpen);
  });

  primaryNavigation.querySelectorAll<HTMLAnchorElement>("a").forEach((link) => {
    link.addEventListener("click", () => setMenuOpen(false));
  });

  document.addEventListener("keydown", (event: KeyboardEvent) => {
    if (event.key === "Escape" && menuToggle.getAttribute("aria-expanded") === "true") {
      setMenuOpen(false);
      menuToggle.focus();
    }
  });

  desktopViewport.addEventListener("change", (event: MediaQueryListEvent) => {
    if (event.matches) setMenuOpen(false);
  });
}

const currentYear = document.querySelector<HTMLElement>("#current-year");

if (currentYear) {
  currentYear.textContent = String(new Date().getFullYear());
}

document.querySelectorAll<HTMLFormElement>("[data-interest-form]").forEach((form) => {
  const feedback = form.querySelector<HTMLElement>("[data-interest-feedback]");
  const submit = form.querySelector<HTMLButtonElement>('button[type="submit"]');
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!form.reportValidity() || !feedback || !submit) return;
    feedback.textContent = "Enviando sua solicitação…";
    feedback.dataset.kind = "";
    submit.disabled = true;
    try {
      const data = new FormData(form);
      const payload = {
        submissionKey: String(data.get("submissionKey") ?? ""),
        vehicleSlug: String(data.get("vehicleSlug") ?? "") || null,
        upcomingArrivalId: String(data.get("upcomingArrivalId") ?? "") || null,
        name: String(data.get("name") ?? ""), phone: String(data.get("phone") ?? ""),
        email: String(data.get("email") ?? "") || null, message: String(data.get("message") ?? "") || null,
        privacyAccepted: data.get("privacyAccepted") === "on", honeypot: String(data.get("honeypot") ?? ""),
      };
      const response = await fetch(form.action, {
        method: "POST", credentials: "same-origin", redirect: "error", cache: "no-store",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
      });
      const result = await response.json() as { erro?: string };
      if (!response.ok) throw Error(result.erro || "Não foi possível enviar agora. Tente novamente.");
      form.reset();
      const key = form.querySelector<HTMLInputElement>('input[name="submissionKey"]');
      if (key && crypto.randomUUID) key.value = crypto.randomUUID();
      feedback.textContent = "Solicitação enviada. A equipe poderá entrar em contato pelos dados informados.";
      feedback.dataset.kind = "success";
    } catch (error) {
      feedback.textContent = error instanceof Error ? error.message : "Não foi possível enviar agora. Tente novamente.";
      feedback.dataset.kind = "error";
    } finally {
      submit.disabled = false;
    }
  });
});

document.querySelectorAll<HTMLFormElement>("[data-visit-form]").forEach((form) => {
  const feedback = form.querySelector<HTMLElement>("[data-visit-feedback]");
  const submit = form.querySelector<HTMLButtonElement>('button[type="submit"]');
  const date = form.querySelector<HTMLInputElement>('[name="visitDate"]');
  const time = form.querySelector<HTMLSelectElement>('[name="desiredAt"]');
  const availability = form.querySelector<HTMLElement>("[data-visit-availability]");
  if (!date || !time || !availability || !submit || !form.dataset.visitRules) return;
  const rules = JSON.parse(form.dataset.visitRules) as VisitTimeRules;
  const updateTimes = () => {
    const now = Date.now();
    const { min, max } = visitDateBounds(rules, now);
    date.min = min;
    date.max = max;
    const selected = time.value;
    const times = visitTimesForDate(date.value, rules, now);
    time.replaceChildren(new Option(date.value ? "Selecione um horário" : "Selecione uma data primeiro", ""),
      ...times.map(option => new Option(option.label, option.value)));
    if (times.some(option => option.value === selected)) time.value = selected;
    time.disabled = times.length === 0;
    submit.disabled = !time.value;
    availability.textContent = date.value && !times.length ? "Nenhum horário pode ser solicitado nessa data. Escolha outra."
      : "A disponibilidade será confirmada pela equipe.";
  };
  date.addEventListener("input", updateTimes);
  time.addEventListener("change", () => { submit.disabled = !time.value; });
  updateTimes();
  form.addEventListener("submit", async (event) => {
    event.preventDefault(); if (!form.reportValidity() || !feedback || !submit) return;
    const data = new FormData(form), localTime = String(data.get("desiredAt") ?? ""), instant = new Date(localTime);
    if (!localTime || Number.isNaN(instant.getTime())) { feedback.textContent = "Informe uma data e um horário válidos."; feedback.dataset.kind = "error"; return; }
    feedback.textContent = "Enviando sua solicitação…"; feedback.dataset.kind = ""; submit.disabled = true;
    try {
      const payload = { submissionKey: String(data.get("submissionKey") ?? ""), name: String(data.get("name") ?? ""), phone: String(data.get("phone") ?? ""),
        email: String(data.get("email") ?? "") || null, purpose: String(data.get("purpose") ?? "other"), vehicleId: null,
        vehicleSlug: String(data.get("vehicleSlug") ?? "") || null, upcomingArrivalId: String(data.get("upcomingArrivalId") ?? "") || null,
        desiredAt: instant.toISOString(), observations: String(data.get("observations") ?? "") || null,
        privacyAccepted: data.get("privacyAccepted") === "on", honeypot: String(data.get("honeypot") ?? "") };
      const response = await fetch(form.action, { method: "POST", credentials: "same-origin", redirect: "error", cache: "no-store",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const result = await response.json() as { erro?: string };
      if (!response.ok) throw Error(result.erro || "Não foi possível solicitar a visita.");
      form.reset(); updateTimes(); const key = form.querySelector<HTMLInputElement>('input[name="submissionKey"]'); if (key && crypto.randomUUID) key.value = crypto.randomUUID();
      feedback.textContent = "Solicitação recebida. A equipe entrará em contato para confirmar a disponibilidade."; feedback.dataset.kind = "success";
    } catch (error) { feedback.textContent = error instanceof Error ? error.message : "Não foi possível enviar agora."; feedback.dataset.kind = "error"; }
    finally { submit.disabled = !time.value; }
  });
});
