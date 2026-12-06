import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import type { WhatsAppSendResult, WhatsAppTransport } from "./whatsapp-transport.js";

const locale = z.string().regex(/^[a-z]{2,3}(?:_[A-Z]{2})?$/);
const template = z.string().regex(/^[a-z0-9_]{1,512}$/);
const settings = z.object({
  version: z.string().regex(/^v[1-9][0-9]*\.[0-9]+$/),
  accessToken: z.string().min(1),
  appSecret: z.string().min(1),
  verificationToken: z.string().min(16).max(200),
  businessAccountId: z.string().regex(/^\d{1,32}$/),
  phoneNumberId: z.string().regex(/^\d{1,32}$/),
  businessPhone: z.string().regex(/^\+[1-9]\d{7,14}$/),
  exactName: template,
  exactLocale: locale,
  similarName: template,
  similarLocale: locale,
  publicOrigin: z.url().refine(value => {
    try {
      const url = new URL(value);
      return url.protocol === "https:" && !url.username && !url.password && url.pathname === "/" && !url.search && !url.hash;
    } catch {
      return false;
    }
  }),
  organization: z.uuid(),
});

export function metaWhatsAppConfig(env: NodeJS.ProcessEnv = process.env) {
  const parsed = settings.safeParse({
    version: env.RADAR_META_GRAPH_VERSION,
    accessToken: env.RADAR_META_ACCESS_TOKEN,
    appSecret: env.RADAR_META_APP_SECRET,
    verificationToken: env.RADAR_META_WEBHOOK_TOKEN,
    businessAccountId: env.RADAR_META_WABA_ID,
    phoneNumberId: env.RADAR_META_PHONE_NUMBER_ID,
    businessPhone: env.RADAR_META_BUSINESS_PHONE,
    exactName: env.RADAR_META_EXACT_TEMPLATE,
    exactLocale: env.RADAR_META_EXACT_LANGUAGE ?? "pt_BR",
    similarName: env.RADAR_META_SIMILAR_TEMPLATE,
    similarLocale: env.RADAR_META_SIMILAR_LANGUAGE ?? "pt_BR",
    publicOrigin: env.RADAR_PUBLIC_ORIGIN,
    organization: env.RADAR_META_ORGANIZATION_ID,
  });
  return parsed.success ? parsed.data : null;
}

export function validMetaSignature(raw: Buffer, signature: string | undefined, secret: string) {
  if (!signature || !/^sha256=[a-f0-9]{64}$/i.test(signature) || !secret) return false;
  const expected = createHmac("sha256", secret).update(raw).digest();
  return timingSafeEqual(expected, Buffer.from(signature.slice(7), "hex"));
}

type MetaConfig = NonNullable<ReturnType<typeof metaWhatsAppConfig>>;
const acceptance = z.object({ messages: z.array(z.object({ id: z.string().min(1).max(512) })).length(1) });

function retryAfter(header: string | null, now: number) {
  if (!header) return undefined;
  const time = /^\d+$/.test(header) ? now + Number(header) * 1000 : Date.parse(header);
  return Number.isFinite(time) && time <= 8.64e15 ? new Date(Math.max(now, time)) : undefined;
}

export class MetaWhatsAppTransport implements WhatsAppTransport {
  constructor(private readonly config: MetaConfig, private readonly request: typeof fetch = fetch) {}

  async sendTemplate(input: Parameters<WhatsAppTransport["sendTemplate"]>[0]): Promise<WhatsAppSendResult> {
    const { version, phoneNumberId, accessToken } = this.config;
    const { recipient, template, candidateKey } = input;
    try {
      const response = await this.request(`https://graph.facebook.com/${version}/${phoneNumberId}/messages`, {
        method: "POST", redirect: "error", signal: AbortSignal.timeout(15000),
        headers: { Authorization: "Bearer " + accessToken, "Content-Type": "application/json" },
        body: JSON.stringify({
          messaging_product: "whatsapp", recipient_type: "individual", to: recipient.slice(1),
          type: "template", biz_opaque_callback_data: candidateKey,
          template: {
            name: template.name, language: { code: template.locale },
            components: [
              { type: "body", parameters: template.parameters.map(text => ({ type: "text", text })) },
              { type: "button", sub_type: "quick_reply", index: "0",
                parameters: [{ type: "payload", payload: "RADAR_STOP" }] },
            ],
          },
        }),
      });
      if (response.status === 429) return { outcome: "retryable", retryAfter: retryAfter(response.headers.get("Retry-After"), Date.now()) };
      if (response.status >= 500 || response.status === 408) return { outcome: "unknown" };
      if (!response.ok) return { outcome: "rejected" };
      const parsed = acceptance.safeParse(await response.json());
      return parsed.success ? { outcome: "accepted", providerMessageId: parsed.data.messages[0].id } : { outcome: "unknown" };
    } catch {
      return { outcome: "unknown" };
    }
  }
}
