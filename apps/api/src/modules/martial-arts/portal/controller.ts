import {
  ArgumentsHost, BadRequestException, Body, Catch, Controller, ForbiddenException, Get, Header, HttpCode,
  HttpException, Inject, Param, Post, Query, Req, Res, UseFilters,
} from "@nestjs/common";
import { serializeCookie, SESSION_DURATION_SECONDS, verifyLoginChallenge } from "@platform/auth-security/security";
import { safeEqual } from "@platform/auth-security/security";
import type { AuthRequest } from "../../../core/auth/auth-request.js";
import { cookie, csrf, requestHeader } from "../../../core/auth/auth-request.js";
import { authSecret } from "../../../core/auth/auth.service.js";
import { SchoolAccess } from "../content/access.js";
import { parse } from "../../automotive/inventory/contracts.js";
import { uuid } from "../content/contracts.js";
import { PortalAccess } from "./access.service.js";
import { PortalAuth } from "./auth.service.js";
import {
  changePortalAccountStatus, createPortalInvitationBatch, createPortalRecovery, portalActivation,
  portalInvitationToken, portalLogin, portalPasswordChange, portalRecovery,
} from "./contracts.js";

type Reply = { header(name: string, value: string | string[]): void; status(code: number): Reply; send(body?: unknown): void };

@Catch()
class PortalErrors {
  catch(error: unknown, host: ArgumentsHost) {
    const reply = host.switchToHttp().getResponse<Reply>();
    const status = error instanceof HttpException ? error.getStatus() : 503;
    const response = error instanceof HttpException ? error.getResponse() : undefined;
    const detail = typeof response === "string" ? response : response && typeof response === "object" && "message" in response
      ? response.message : undefined;
    const message = typeof detail === "string" ? detail : Array.isArray(detail) ? detail.join(" ") : undefined;
    reply.header("Cache-Control", "no-store, private");
    reply.header("Referrer-Policy", "no-referrer");
    reply.status(status).send({ erro: status >= 500 ? "Portal temporariamente indisponível." : message ?? "Solicitação rejeitada." });
  }
}

function readJson<T>(schema: { safeParse(value: unknown): { success: true; data: T } | { success: false; error: { issues: Array<{ path: PropertyKey[]; message: string }> } } }, value: unknown): T {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  throw new BadRequestException(result.error.issues.map((issue) => issue.message).join(" "));
}

function bridge(request: AuthRequest, mutation = false) {
  const configured = process.env.AUTH_BRIDGE_KEY ?? "";
  const origin = process.env.MARTIAL_ARTS_APP_ORIGIN ?? "";
  let secure = false;
  try {
    const parsed = new URL(origin);
    if (parsed.origin !== origin || !["http:", "https:"].includes(parsed.protocol)) throw new Error();
    secure = parsed.protocol === "https:";
  } catch { throw new ForbiddenException("Portal indisponível."); }
  const received = requestHeader(request, "x-auth-bridge") ?? "";
  if (!/^[A-Za-z0-9_-]{43}$/.test(configured) || !safeEqual(received, configured) ||
      (mutation && requestHeader(request, "origin") !== origin)) throw new ForbiddenException("Solicitação não autorizada.");
  return secure;
}

function portalCookie(secure: boolean, type: "session" | "login") {
  return `${secure ? "__Host-" : ""}martial_portal_${type}`;
}

@Controller("admin/martial-arts/:organizationId/portal-access")
@UseFilters(PortalErrors)
export class AdminPortalAccessController {
  constructor(@Inject(SchoolAccess) private readonly access: SchoolAccess, @Inject(PortalAccess) private readonly service: PortalAccess) {}

  @Get("recipients") @Header("Cache-Control", "no-store, private")
  async recipients(@Req() request: AuthRequest, @Param("organizationId") raw: string, @Query("q") query?: string) {
    const org = parse(uuid, raw);
    await this.access.authorize(request, org, "martial_arts.portal.manage");
    const search = typeof query === "string" ? query.trim().slice(0, 100) : "";
    return this.service.recipients(org, search);
  }

  @Get() @Header("Cache-Control", "no-store, private")
  async list(@Req() request: AuthRequest, @Param("organizationId") raw: string) {
    const org = parse(uuid, raw);
    await this.access.authorize(request, org, "martial_arts.portal.manage");
    return this.service.list(org);
  }

  @Post("invitations") @Header("Cache-Control", "no-store, private")
  async createInvitations(@Req() request: AuthRequest, @Param("organizationId") raw: string, @Body() body: unknown) {
    const org = parse(uuid, raw);
    const actor = await this.access.authorize(request, org, "martial_arts.portal.manage", true);
    return this.service.createInvitations(org, actor, readJson(createPortalInvitationBatch, body).invitations);
  }

  @Post("invitations/:invitationId/regenerate") @Header("Cache-Control", "no-store, private")
  async regenerate(@Req() request: AuthRequest, @Param("organizationId") raw: string, @Param("invitationId") rawId: string) {
    const org = parse(uuid, raw); const id = parse(uuid, rawId);
    const actor = await this.access.authorize(request, org, "martial_arts.portal.manage", true);
    return this.service.regenerateInvitation(org, actor, id);
  }

  @Post("invitations/:invitationId/revoke") @Header("Cache-Control", "no-store, private")
  async revokeInvitation(@Req() request: AuthRequest, @Param("organizationId") raw: string, @Param("invitationId") rawId: string) {
    const org = parse(uuid, raw); const id = parse(uuid, rawId);
    const actor = await this.access.authorize(request, org, "martial_arts.portal.manage", true);
    return this.service.revokeInvitation(org, actor, id);
  }

  @Post("recovery") @Header("Cache-Control", "no-store, private")
  async recover(@Req() request: AuthRequest, @Param("organizationId") raw: string, @Body() body: unknown) {
    const org = parse(uuid, raw); const actor = await this.access.authorize(request, org, "martial_arts.portal.manage", true);
    return this.service.createRecoveryInvitation(org, actor, readJson(createPortalRecovery, body));
  }

  @Post("accounts/:userId/status") @Header("Cache-Control", "no-store, private")
  async status(@Req() request: AuthRequest, @Param("organizationId") raw: string, @Param("userId") rawId: string, @Body() body: unknown) {
    const org = parse(uuid, raw); const userId = parse(uuid, rawId);
    const actor = await this.access.authorize(request, org, "martial_arts.portal.manage", true);
    const input = readJson(changePortalAccountStatus, body);
    return this.service.changeAccountStatus(org, actor, userId, input.status);
  }

  @Post("accounts/:userId/sessions/revoke") @Header("Cache-Control", "no-store, private")
  async revokeSessions(@Req() request: AuthRequest, @Param("organizationId") raw: string, @Param("userId") rawId: string) {
    const org = parse(uuid, raw); const userId = parse(uuid, rawId);
    const actor = await this.access.authorize(request, org, "martial_arts.portal.manage", true);
    return this.service.revokeSessions(org, actor, userId);
  }

  @Post("access/:accessId/revoke") @Header("Cache-Control", "no-store, private")
  async revokeAccess(@Req() request: AuthRequest, @Param("organizationId") raw: string, @Param("accessId") rawId: string) {
    const org = parse(uuid, raw); const accessId = parse(uuid, rawId);
    const actor = await this.access.authorize(request, org, "martial_arts.portal.manage", true);
    return this.service.revokeAccess(org, actor, accessId);
  }
}

@Controller("portal")
@UseFilters(PortalErrors)
export class PortalController {
  constructor(@Inject(PortalAuth) private readonly auth: PortalAuth) {}

  @Get("auth/challenge") @Header("Cache-Control", "no-store, private")
  challenge(@Req() request: AuthRequest, @Res({ passthrough: true }) reply: Reply) {
    const secure = bridge(request);
    const challenge = this.auth.challenge();
    reply.header("Set-Cookie", serializeCookie(portalCookie(secure, "login"), challenge.signedCookie,
      { secure, maxAge: 900, sameSite: "Strict" }));
    return { csrf: challenge.token };
  }

  @Post("auth/login") @Header("Cache-Control", "no-store, private") @HttpCode(200)
  async login(@Req() request: AuthRequest, @Res({ passthrough: true }) reply: Reply, @Body() raw: unknown) {
    const secure = bridge(request, true);
    const submitted = requestHeader(request, "x-csrf-token");
    if (!verifyLoginChallenge(authSecret(), cookie(request, portalCookie(secure, "login")), submitted)) throw new ForbiddenException("Solicitação inválida.");
    const input = readJson(portalLogin, raw);
    const result = await this.auth.login(input.identifier, input.password, requestHeader(request, "x-auth-address") ?? "unknown");
    await this.auth.revokeToken(cookie(request, portalCookie(secure, "session")));
    reply.header("Set-Cookie", [
      serializeCookie(portalCookie(secure, "session"), result.token, { secure, maxAge: SESSION_DURATION_SECONDS }),
      serializeCookie(portalCookie(secure, "login"), "", { secure, maxAge: 0, sameSite: "Strict" }),
    ]);
    return result.user;
  }

  @Get("auth/me") @Header("Cache-Control", "no-store, private")
  async me(@Req() request: AuthRequest) {
    const secure = bridge(request);
    const { row, csrf: token } = await this.auth.session(cookie(request, portalCookie(secure, "session")));
    return { user: { id: row.userId, name: row.name, email: row.email, username: row.username }, csrf: token };
  }

  @Post("auth/logout") @Header("Cache-Control", "no-store, private") @HttpCode(204)
  async logout(@Req() request: AuthRequest, @Res({ passthrough: true }) reply: Reply) {
    const secure = bridge(request, true); const name = portalCookie(secure, "session");
    const { row, csrf: token } = await this.auth.session(cookie(request, name)); csrf(request, token);
    await this.auth.logout(row.id);
    reply.header("Set-Cookie", serializeCookie(name, "", { secure, maxAge: 0 }));
  }

  @Post("auth/activation/inspect") @Header("Cache-Control", "no-store, private")
  async inspectActivation(@Req() request: AuthRequest, @Body() raw: unknown) {
    bridge(request, true); const { token } = readJson(portalInvitationToken, raw);
    return this.auth.inspectInvitation(token);
  }

  @Post("auth/activation/complete") @Header("Cache-Control", "no-store, private")
  async activate(@Req() request: AuthRequest, @Res({ passthrough: true }) reply: Reply, @Body() raw: unknown) {
    const secure = bridge(request, true); const input = readJson(portalActivation, raw);
    const result = await this.auth.activate(input.token, input.password, input.existingPassword);
    reply.header("Set-Cookie", serializeCookie(portalCookie(secure, "session"), result.token,
      { secure, maxAge: SESSION_DURATION_SECONDS }));
    return result.user;
  }

  @Post("auth/recovery/complete") @Header("Cache-Control", "no-store, private")
  async completeRecovery(@Req() request: AuthRequest, @Body() raw: unknown) {
    bridge(request, true); const input = readJson(portalRecovery, raw);
    return this.auth.completeRecovery(input.token, input.password);
  }

  @Post("auth/password/change") @Header("Cache-Control", "no-store, private")
  async changePassword(@Req() request: AuthRequest, @Body() raw: unknown) {
    const secure = bridge(request, true); const { row, csrf: token } = await this.auth.session(cookie(request, portalCookie(secure, "session")));
    csrf(request, token); const input = readJson(portalPasswordChange, raw);
    return this.auth.changePassword(row.id, row.userId, input.currentPassword, input.newPassword);
  }

  @Get("dependents") @Header("Cache-Control", "no-store, private")
  async dependents(@Req() request: AuthRequest) {
    const secure = bridge(request); const { row } = await this.auth.session(cookie(request, portalCookie(secure, "session")));
    return this.auth.dependents(row.userId);
  }

  @Get("dependents/:studentId/profile") @Header("Cache-Control", "no-store, private")
  async profile(@Req() request: AuthRequest, @Param("studentId") rawId: string) {
    const secure = bridge(request); const { row } = await this.auth.session(cookie(request, portalCookie(secure, "session")));
    return this.auth.profile(row.userId, parse(uuid, rawId));
  }

  @Get("dependents/:studentId/academic") @Header("Cache-Control", "no-store, private")
  async academic(@Req() request: AuthRequest, @Param("studentId") rawId: string) {
    const secure = bridge(request); const { row } = await this.auth.session(cookie(request, portalCookie(secure, "session")));
    return this.auth.academic(row.userId, parse(uuid, rawId));
  }
}
