const form = document.querySelector<HTMLFormElement>("[data-admin-login]");
const password = document.querySelector<HTMLInputElement>("#admin-password");
const toggle = document.querySelector<HTMLButtonElement>(".admin-password-toggle");
const submitLabel = document.querySelector<HTMLElement>("[data-submit-label]");

toggle?.addEventListener("click", () => {
  if (!password) return;
  const showing = password.type === "text";
  password.type = showing ? "password" : "text";
  toggle.textContent = showing ? "Mostrar" : "Ocultar";
  toggle.setAttribute("aria-pressed", String(!showing));
});

const errorMessage = document.querySelector<HTMLElement>("[data-login-message]");

form?.addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = form.querySelector<HTMLButtonElement>("button[type='submit']");
  if (!button) return;
  button.disabled = true;
  form.setAttribute("aria-busy", "true");
  if (submitLabel) submitLabel.textContent = "Verificando…";

  try {
    const formData = new FormData(form);
    const body = new URLSearchParams();
    formData.forEach((value, key) => {
      if (typeof value === "string") body.append(key, value);
    });
    const response = await fetch(form.action, {
      method: "POST",
      credentials: "same-origin",
      redirect: "manual",
      headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
      body,
    });

    if (response.ok) {
      const result = (await response.json()) as { redirectTo?: string };
      window.location.assign(result.redirectTo === "/admin" ? result.redirectTo : "/admin");
      return;
    }

    const result = (await response.json().catch(() => undefined)) as { erro?: string } | undefined;
    if (errorMessage) {
      errorMessage.textContent = response.status === 429 || result?.erro === "limite"
        ? "Não foi possível entrar agora. Tente novamente mais tarde."
        : response.status === 401 || result?.erro === "credenciais"
          ? "E-mail ou senha não conferem."
          : response.status === 403
            ? "Não foi possível validar esta solicitação. Atualize a página e tente novamente."
            : "Não foi possível entrar agora. Tente novamente mais tarde.";
      errorMessage.hidden = false;
      errorMessage.focus();
    }
  } catch {
    if (errorMessage) {
      errorMessage.textContent = "Não foi possível entrar agora. Verifique sua conexão e tente novamente.";
      errorMessage.hidden = false;
      errorMessage.focus();
    }
  } finally {
    button.disabled = false;
    form.removeAttribute("aria-busy");
    if (submitLabel) submitLabel.textContent = "Entrar";
  }
});
