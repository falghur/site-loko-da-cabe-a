import {
  ArgumentsHost, BadRequestException, Body, Catch, Controller, ForbiddenException, Get, Header, HttpCode,
  HttpException, Inject, Post, Query, Req, Res, UseFilters,
} from "@nestjs/common";
import {
  createLoginChallenge, serializeCookie, SESSION_DURATION_SECONDS, verifyLoginChallenge,
} from "@platform/auth-security/security";
import { PanelAccess, panelAccessChange, panelAccessQuery } from "./panel-access.service.js";
import { AuthService, authSecret, UUID } from "./auth.service.js";

type Reply = {
  header(name: string, value: string | string[]): void;
  status(code: number): Reply;
  send(body: unknown): void;
};

import { boundary, cookie, cookieName, csrf, requestHeader, type AuthRequest as Request } from "./auth-request.js";

function organization(value: unknown) {
  if (typeof value !== "string" || !UUID.test(value)) throw new BadRequestException("Organização inválida.");
  return value.toLowerCase();
}

@Catch()
class AuthErrorFilter {
  catch(error: unknown, host: ArgumentsHost) {
    const reply = host.switchToHttp().getResponse<Reply>();
    const status = error instanceof HttpException ? error.getStatus() : 503;
    reply.header("Cache-Control", "no-store, private");
    const request = host.switchToHttp().getRequest<{ url?: string }>();
    const management = request.url?.startsWith("/auth/managed-users");
    reply.status(status).send({ erro: status >= 500 ? "Autenticação indisponível."
      : management && error instanceof HttpException ? error.message : "Solicitação rejeitada." });
  }
}

@Controller("auth")
@UseFilters(AuthErrorFilter)
export class AuthController {
  constructor(@Inject(AuthService) private readonly auth: AuthService,
    @Inject(PanelAccess) private readonly panelAccess: PanelAccess) {}

  @Get("managed-users")
  @Header("Cache-Control", "no-store, private")
  async managedUsers(@Req() request: Request, @Query() raw: unknown) {
    await this.platformManager(request);
    const query = panelAccessQuery.safeParse(raw);
    if (!query.success) throw new BadRequestException("Consulta inválida.");
    return this.panelAccess.list(query.data);
  }

  @Post("managed-users/change")
  @Header("Cache-Control", "no-store, private")
  @HttpCode(204)
  async changeManagedUser(@Req() request: Request, @Body() raw: unknown) {
    const sessionId = await this.platformManager(request, true);
    const input = panelAccessChange.safeParse(raw);
    if (!input.success) throw new BadRequestException("Revise os dados da conta.");
    await this.panelAccess.change(sessionId, input.data);
  }

  private async platformManager(request: Request, mutation = false) {
    const config = boundary(request, mutation);
    if (!config.sharedAdmin) throw new ForbiddenException("Acesso não autorizado.");
    const { row, csrf: token } = await this.auth.session(cookie(request, cookieName(config, "session")));
    if (!row.platform_admin) throw new ForbiddenException("Acesso não autorizado.");
    if (mutation) csrf(request, token);
    return row.id;
  }

  @Get("challenge")
  @Header("Cache-Control", "no-store, private")
  challenge(@Req() request: Request, @Res({ passthrough: true }) reply: Reply) {
    const config = boundary(request);
    const challenge = createLoginChallenge(authSecret());
    reply.header("Set-Cookie", serializeCookie(cookieName(config, "login"), challenge.signedCookie,
      { secure: config.secure, maxAge: 900, sameSite: "Strict" }));
    return { csrf: challenge.token };
  }

  @Post("login")
  @Header("Cache-Control", "no-store, private")
  @HttpCode(200)
  async login(@Req() request: Request, @Res({ passthrough: true }) reply: Reply,
    @Body() body: { email?: unknown; password?: unknown; organizationId?: unknown } | null) {
    const config = boundary(request, true);
    const loginCookie = cookieName(config, "login");
    if (!verifyLoginChallenge(authSecret(), cookie(request, loginCookie), requestHeader(request, "x-csrf-token"))) {
      throw new ForbiddenException("Solicitação inválida.");
    }
    const email = body?.email;
    const password = body?.password;
    if (typeof email !== "string" || email.length > 254 || typeof password !== "string" ||
        !password || Buffer.byteLength(password) > 1024) throw new BadRequestException("Credenciais inválidas.");
    const org = body?.organizationId === undefined ? undefined : organization(body.organizationId);
    const result = await this.auth.login(email, password, requestHeader(request, "x-auth-address") ?? "unknown", org);
    if (result.status !== "ok") throw new HttpException("Credenciais inválidas.", result.status === "limited" ? 429 : 401);
    const previous = cookie(request, cookieName(config, "session"));
    if (previous) {
      await this.auth.session(previous).then(({ row }) => this.auth.logout(row.id), (error) => {
        if (!(error instanceof HttpException) || error.getStatus() !== 401) throw error;
      });
    }
    reply.header("Set-Cookie", [
      serializeCookie(cookieName(config, "session"), result.token, { secure: config.secure, maxAge: SESSION_DURATION_SECONDS }),
      serializeCookie(loginCookie, "", { secure: config.secure, maxAge: 0, sameSite: "Strict" }),
    ]);
    return { status: "ok" };
  }

  @Get("me")
  @Header("Cache-Control", "no-store, private")
  async me(@Req() request: Request) {
    const { row, csrf: token } = await this.active(request);
    const selected = row.organization_id
      ? (await this.auth.organizations(row.user_id)).find(({ id }) => id === row.organization_id)
      : undefined;
    return { id: row.user_id, name: row.name, email: row.email, platformAdmin: row.platform_admin, organization: selected ?? null, csrf: token };
  }

  @Get("organizations")
  @Header("Cache-Control", "no-store, private")
  async organizations(@Req() request: Request) {
    const { row } = await this.active(request);
    return this.auth.organizations(row.user_id);
  }

  @Get("automotive/:organizationId")
  @Header("Cache-Control", "no-store, private")
  async automotiveAccess(@Req() request: Request & { params: { organizationId: string } }) {
    if (boundary(request).sharedAdmin) throw new ForbiddenException("Acesso não autorizado.");
    const { row, csrf: token } = await this.active(request);
    const org = organization(request.params.organizationId);
    if (row.organization_id !== org) throw new ForbiddenException("Acesso não autorizado.");
    const membership = await this.auth.requireMembership(row.user_id, org, true);
    return { id: row.user_id, name: row.name, email: row.email, role: membership.role, sessionId: row.id, csrfToken: token };
  }

  @Post("organization/select")
  @Header("Cache-Control", "no-store, private")
  @HttpCode(204)
  async select(@Req() request: Request, @Body() body: { organizationId?: unknown } | null) {
    const { row, csrf: token } = await this.active(request, true);
    csrf(request, token);
    await this.auth.select(row.id, row.user_id, organization(body?.organizationId));
  }

  @Post("logout")
  @Header("Cache-Control", "no-store, private")
  @HttpCode(204)
  async logout(@Req() request: Request, @Res({ passthrough: true }) reply: Reply) {
    const config = boundary(request, true);
    const name = cookieName(config, "session");
    const { row, csrf: token } = await this.auth.session(cookie(request, name));
    csrf(request, token);
    await this.auth.logout(row.id);
    reply.header("Set-Cookie", serializeCookie(name, "", { secure: config.secure, maxAge: 0 }));
  }

  private active(request: Request, mutation = false) {
    const config = boundary(request, mutation);
    return this.auth.session(cookie(request, cookieName(config, "session")));
  }
}
