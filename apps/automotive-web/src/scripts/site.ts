export {};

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
      form.reset(); const key = form.querySelector<HTMLInputElement>('input[name="submissionKey"]'); if (key && crypto.randomUUID) key.value = crypto.randomUUID();
      feedback.textContent = "Solicitação recebida. A equipe entrará em contato para confirmar a disponibilidade."; feedback.dataset.kind = "success";
    } catch (error) { feedback.textContent = error instanceof Error ? error.message : "Não foi possível enviar agora."; feedback.dataset.kind = "error"; }
    finally { submit.disabled = false; }
  });
});
