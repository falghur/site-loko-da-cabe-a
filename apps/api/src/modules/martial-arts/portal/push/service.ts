import { ConflictException, Inject, Injectable } from "@nestjs/common";
import { sql } from "@platform/database";
import { z } from "zod";
import { DatabaseService } from "../../../../core/database/database.service.js";

export const pushCategories = ["academic", "announcements", "financial", "achievements", "events", "training"] as const;
const categories = z.array(z.enum(pushCategories)).max(pushCategories.length).transform(values => [...new Set(values)]);

const supportedHosts = new Set([
  "fcm.googleapis.com", "android.googleapis.com", "updates.push.services.mozilla.com", "web.push.apple.com",
]);
function validEndpoint(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && supportedHosts.has(url.hostname) && !url.port &&
      !url.username && !url.password && !url.hash && url.pathname !== "/";
  } catch { return false; }
}

export const deviceInput = z.strictObject({
  endpoint: z.string().max(2048).refine(validEndpoint, "Serviço de push indisponível neste navegador."),
  expirationTime: z.number().int().min(0).max(253402300799999).nullable(),
  keys: z.strictObject({ p256dh: z.string().regex(/^B[A-Za-z0-9_-]{86}$/), auth: z.string().regex(/^[A-Za-z0-9_-]{22}$/) }),
  categories,
});
export const removeInput = z.strictObject({ endpoint: z.string().max(2048).refine(validEndpoint) });
export const pushSettingsInput = z.strictObject({ enabled: z.boolean(), categories });

export function pushConfig() {
  const publicKey = process.env.PORTAL_PUSH_VAPID_PUBLIC_KEY ?? "";
  const privateKey = process.env.PORTAL_PUSH_VAPID_PRIVATE_KEY ?? "";
  const subject = process.env.PORTAL_PUSH_VAPID_SUBJECT ?? "";
  return process.env.PORTAL_PUSH_ENABLED === "true" && /^B[A-Za-z0-9_-]{86}$/.test(publicKey) &&
    /^[A-Za-z0-9_-]{43}$/.test(privateKey) && /^(mailto:|https:\/\/)[^\s]+$/.test(subject)
    ? { publicKey, privateKey, subject } : null;
}

@Injectable()
export class PortalPush {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}
  private get db() { return this.database.connections.core.db; }

  async settings(org: string) {
    const { rows: [row] } = await this.db.execute<{enabled:boolean;categories:string[]}>(sql`
      SELECT enabled,categories FROM platform.portal_push_settings WHERE organization_id=${org}
    `);
    return { enabled: row?.enabled ?? false, categories: row?.categories ?? [...pushCategories] };
  }

  async saveSettings(org: string, input: z.infer<typeof pushSettingsInput>) {
    await this.db.execute(sql`
      INSERT INTO platform.portal_push_settings(organization_id,enabled,categories)
      VALUES(${org},${input.enabled},ARRAY[${sql.join(input.categories.map(category=>sql`${category}`),sql`, `)}]::text[])
      ON CONFLICT(organization_id) DO UPDATE SET enabled=excluded.enabled,categories=excluded.categories
    `);
    return this.settings(org);
  }

  async deviceSettings(org: string, user: string, session: string) {
    const config = pushConfig(), settings = await this.settings(org);
    const { rows } = await this.db.execute<{endpoint:string;categories:string[]}>(sql`
      SELECT endpoint,categories FROM platform.portal_push_devices
      WHERE organization_id=${org} AND user_id=${user} AND session_id=${session}
        AND (expires_at IS NULL OR expires_at>now())
    `);
    return {
      publicKey: settings.enabled ? config?.publicKey ?? null : null,
      categories: settings.categories,
      devices: rows,
    };
  }

  async register(org: string, user: string, session: string, input: z.infer<typeof deviceInput>) {
    if (!pushConfig() || !(await this.settings(org)).enabled) throw new ConflictException("Notificações push indisponíveis.");
    const expires = input.expirationTime === null ? null : new Date(input.expirationTime);
    if (expires && expires.getTime() <= Date.now()) throw new ConflictException("Assinatura expirada.");
    await this.db.transaction(async tx => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${session},0))`);
      await tx.execute(sql`DELETE FROM platform.portal_push_devices WHERE session_id=${session} AND endpoint<>${input.endpoint}`);
      await tx.execute(sql`
        INSERT INTO platform.portal_push_devices(organization_id,user_id,session_id,endpoint,public_key,auth_key,expires_at,categories)
        VALUES(${org},${user},${session},${input.endpoint},${input.keys.p256dh},${input.keys.auth},${expires},
          ARRAY[${sql.join(input.categories.map(category=>sql`${category}`),sql`, `)}]::text[])
        ON CONFLICT(endpoint) DO UPDATE SET organization_id=excluded.organization_id,user_id=excluded.user_id,
          session_id=excluded.session_id,public_key=excluded.public_key,auth_key=excluded.auth_key,
          expires_at=excluded.expires_at,categories=excluded.categories,
          enabled_since=CASE WHEN portal_push_devices.session_id=excluded.session_id THEN portal_push_devices.enabled_since ELSE now() END
      `);
    });
    return { registered: true };
  }

  async remove(org: string, user: string, session: string, endpoint: string) {
    await this.db.execute(sql`
      DELETE FROM platform.portal_push_devices WHERE organization_id=${org} AND user_id=${user}
        AND session_id=${session} AND endpoint=${endpoint}
    `);
    return { registered: false };
  }
}
