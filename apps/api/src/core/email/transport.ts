import { z } from "zod";

export type EmailMessage = { to: string; subject: string; text: string; actionUrl?: string };

export interface EmailTransport {
  send(message: EmailMessage): Promise<{ providerMessageId: string }>;
}

const businesses = {
  automotive: { name: "Guara Motors", sender: "AUTOMOTIVE_EMAIL_FROM" },
  martialArts: { name: "Shen Zhen Tao", sender: "MARTIAL_ARTS_EMAIL_FROM" },
};

const messageSchema = z.object({
  to: z.email(),
  subject: z.string().trim().min(1).max(250).regex(/^[^\r\n]+$/),
  text: z.string().min(1),
  actionUrl: z.url({ protocol: /^https?$/ }).optional(),
});

export function emailTransport(
  business: keyof typeof businesses,
  env: NodeJS.ProcessEnv = process.env,
  request: typeof fetch = fetch,
): EmailTransport {
  const { name, sender } = businesses[business];
  const address = z.email().safeParse(env[sender]);
  if (!address.success) throw new Error("Remetente inválido para " + sender);
  const email = address.data;
  const local = env.EMAIL_TRANSPORT === "mailpit" && ["development", "test"].includes(env.NODE_ENV ?? "");
  const key = env.SENDPULSE_API_KEY?.trim();
  if (!local && !(env.NODE_ENV === "production" && env.EMAIL_TRANSPORT === "sendpulse" && key)) {
    throw new Error("Transporte de e-mail indisponível neste ambiente.");
  }

  return {
    async send(message) {
      const { to, subject, text, actionUrl } = messageSchema.parse(message);
      const headers = new Headers({ "Content-Type": "application/json" });
      if (!local) headers.set("Authorization", "Bearer " + key);
      let html = "<p>" + text.replaceAll("&", "&amp;").replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;").replace(/\r?\n/g, "<br>") + "</p>";
      if (actionUrl) {
        const href = new URL(actionUrl).href.replaceAll("&", "&amp;").replaceAll('"', "&quot;");
        html = html.replace(href, () => `<a href="${href}" rel="noreferrer">Abrir link do portal</a>`);
      }
      const payload = local
        ? { From: { Name: name, Email: email }, To: [{ Email: to }], Subject: subject, Text: text, HTML: html }
        : { email: { from: { name, email }, to: [{ email: to }], subject, text, html: Buffer.from(html).toString("base64"), auto_plain_text: false } };
      const url = local ? "http://mailpit:8025/api/v1/send" : "https://api.sendpulse.com/smtp/emails";
      const response = await request(url, {
        method: "POST", headers, body: JSON.stringify(payload), redirect: "error", signal: AbortSignal.timeout(10000),
      });
      if (!response.ok) throw new Error("Falha no envio de e-mail (HTTP " + response.status + ").");
      const data: unknown = await response.json().catch(() => null);
      const result = local
        ? z.object({ ID: z.string().min(1) }).transform(value => value.ID).safeParse(data)
        : z.object({ result: z.literal(true), id: z.string().min(1) }).transform(value => value.id).safeParse(data);
      if (!result.success) throw new Error("Envio de e-mail não confirmado.");
      return { providerMessageId: result.data };
    },
  };
}
