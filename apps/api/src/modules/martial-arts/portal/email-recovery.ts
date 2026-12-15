import { ConflictException } from "@nestjs/common";
import { createHash, createHmac } from "node:crypto";
import { sql } from "@platform/database";
import { createOpaqueToken } from "@platform/auth-security/security";
import { authSecret } from "../../../core/auth/auth.service.js";
import type { DatabaseService } from "../../../core/database/database.service.js";
import { emailTransport } from "../../../core/email/transport.js";

type Core = DatabaseService["connections"]["core"]["db"];
async function reserve(core: Core, org: string, value: string, max: number) {
  const key = createHmac("sha256", authSecret()).update("portal-email:" + org + ":" + value).digest("hex");
  const { rows } = await core.execute(sql`
    INSERT INTO platform.login_limits AS l (key_hash,attempts,opened_at) VALUES (${key},1,now())
    ON CONFLICT (key_hash) DO UPDATE SET
      attempts=CASE WHEN l.opened_at<=now()-interval '15 minutes' THEN 1 ELSE l.attempts+1 END,
      opened_at=CASE WHEN l.opened_at<=now()-interval '15 minutes' THEN now() ELSE l.opened_at END
    WHERE l.attempts<${max} OR l.opened_at<=now()-interval '15 minutes' RETURNING attempts`);
  return rows.length > 0;
}

export async function requestEmailLink(core: Core, org: string, input: string, address: string) {
  const identifier = input.trim().toLowerCase();
  if (!await reserve(core, org, "reset:ip:" + address, 15)) return;
  if (!await reserve(core, org, "reset:id:" + identifier, 3)) return;
  const origin = process.env.MARTIAL_ARTS_APP_ORIGIN;
  const local = process.env.NODE_ENV !== "production" && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin ?? "");
  if (!origin || (!local && !origin.startsWith("https://")) || new URL(origin).origin !== origin)
    throw new ConflictException("Endereço do portal indisponível.");
  const transport = emailTransport("martialArts");
  const token = createOpaqueToken();
  const hash = createHash("sha256").update(token).digest("hex");
  const { rows: [account] } = await core.execute<{email: string}>(sql`
    UPDATE platform.portal_accounts a SET email_link_digest=${hash},email_link_kind='reset',
      email_verified_at=coalesce(a.email_verified_at,confirmed.identity_verified_at),
      email_link_expires_at=now()+interval '1 hour'
    FROM platform.users u
    LEFT JOIN LATERAL (
      SELECT i.identity_verified_at FROM platform.portal_invitations i
      WHERE i.organization_id=${org} AND i.purpose='activation' AND i.consumed_by=u.id
        AND i.consumed_at IS NOT NULL AND i.revoked_at IS NULL AND i.recipient_email=u.email
      ORDER BY i.identity_verified_at DESC LIMIT 1
    ) confirmed ON true
    WHERE u.id=a.user_id AND a.organization_id=${org} AND a.status='active'
      AND u.is_active AND u.email IS NOT NULL AND (u.email=${identifier} OR u.username=${identifier})
      AND (a.email_verified_at IS NOT NULL OR confirmed.identity_verified_at IS NOT NULL)
      AND NOT EXISTS (SELECT 1 FROM platform.memberships m WHERE m.user_id=u.id)
      AND (a.email_link_kind='verify' OR a.email_link_expires_at IS NULL OR a.email_link_expires_at<=now()+interval '59 minutes')
    RETURNING u.email`);
  if (!account) return;
  const url = new URL("/portal/recuperar-acesso/", origin);
  url.hash = token;
  try {
    await transport.send({
      to: account.email, actionUrl: url.href,
      subject: "Redefina sua senha do portal",
      text: `Shen Zhen Tao · Portal do aluno\n\nPara redefinir sua senha, abra o link abaixo. Ele vale por uma hora e só pode ser usado uma vez.\n\n${url.href}\n\nSe você não fez essa solicitação, ignore esta mensagem.`,
    });
  } catch {
    await core.execute(sql`UPDATE platform.portal_accounts SET email_link_digest=NULL,email_link_kind=NULL,
      email_link_expires_at=NULL WHERE organization_id=${org} AND email_link_digest=${hash}`);
    throw new ConflictException("Não foi possível enviar o e-mail agora. Tente novamente mais tarde.");
  }
}
