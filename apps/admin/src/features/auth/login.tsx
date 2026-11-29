import { useState, type FormEvent } from "react";
import { LogIn } from "lucide-react";
import { z } from "zod";
import { Button, Input, Panel } from "../../components/ui";
import { ApiError, authApi } from "../../lib/auth-api";

const credentials = z.object({ email: z.string().trim().min(1).max(254), password: z.string().min(1).max(1024) });

export function Login({ expired, onLogin }: { expired: boolean; onLogin: () => Promise<void> }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    const input = credentials.safeParse(Object.fromEntries(new FormData(form)));
    if (!input.success) {
      setError("Informe um e-mail válido e a senha.");
      return;
    }
    setError("");
    setPending(true);
    try {
      await authApi.login(input.data.email, input.data.password);
      form.reset();
      await onLogin();
    } catch (failure) {
      const status = failure instanceof ApiError ? failure.status : 0;
      setError(status === 401 ? "E-mail ou senha inválidos." : status === 429
        ? "Muitas tentativas. Aguarde antes de tentar novamente."
        : "Não foi possível entrar. Tente novamente.");
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="login-page">
      <Panel className="login-panel">
        <LogIn className="login-symbol" size={22} aria-hidden="true" />
        <h1>Administração</h1>
        <p>{expired ? "Sua sessão terminou. Entre novamente." : "Entre com sua conta para acessar o painel."}</p>
        <form className="grid gap-4" onSubmit={submit} aria-busy={pending}>
          <div className="field">
            <label htmlFor="email">E-mail</label>
            <Input id="email" name="email" type="email" autoComplete="username" required maxLength={254} />
          </div>
          <div className="field">
            <label htmlFor="password">Senha</label>
            <Input id="password" name="password" type="password" autoComplete="current-password" required maxLength={1024} />
          </div>
          {error && <p className="error" role="alert">{error}</p>}
          <Button type="submit" className="primary" disabled={pending}>{pending ? "Entrando…" : "Entrar"}</Button>
        </form>
      </Panel>
    </main>
  );
}
