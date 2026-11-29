import { ArgumentsHost, Body, Catch, Controller, Get, Header, HttpCode, HttpException, Inject, Param, Post, Put, Query, Req, UseFilters } from "@nestjs/common";
import { boundary } from "../../../core/auth/auth-request.js";
import type { AuthRequest } from "../../../core/auth/auth-request.js";
import { InventoryAccess } from "../inventory/access.js";
import { parse } from "../inventory/contracts.js";
import { AutomotiveContacts } from "./service.js";
import { leadChangeInput, leadListQuery, publicLeadInput, settingsInput, uuid } from "./contracts.js";

@Catch()
class ContactErrors {
  catch(error: unknown, host: ArgumentsHost) {
    const reply = host.switchToHttp().getResponse<{ header(name: string, value: string): void; status(code: number): { send(body: unknown): void } }>();
    const status = error instanceof HttpException ? error.getStatus() : 503;
    const payload = error instanceof HttpException ? error.getResponse() : undefined;
    const message = typeof payload === "string" ? payload : payload && typeof payload === "object" && "message" in payload && typeof payload.message === "string"
      ? payload.message : status === 400 ? "Revise os campos enviados." : "Solicitação temporariamente indisponível.";
    reply.header("Cache-Control", "no-store");
    reply.status(status).send({ erro: status >= 500 ? "Solicitação temporariamente indisponível." : message });
  }
}

@Controller("admin/automotive/:organizationId")
@UseFilters(ContactErrors)
export class AdminAutomotiveContactsController {
  constructor(@Inject(InventoryAccess) private readonly access: InventoryAccess, @Inject(AutomotiveContacts) private readonly contacts: AutomotiveContacts) {}

  @Get("settings")
  @Header("Cache-Control", "no-store, private")
  async getSettings(@Req() req: AuthRequest, @Param("organizationId") rawOrg: string) {
    const org = parse(uuid, rawOrg);
    await this.access.authorizeEither(req, org, ["automotive.settings.read", "automotive.settings.manage"]);
    return this.contacts.settings(org);
  }

  @Put("settings")
  @Header("Cache-Control", "no-store, private")
  async putSettings(@Req() req: AuthRequest, @Param("organizationId") rawOrg: string, @Body() body: unknown) {
    const org = parse(uuid, rawOrg);
    const actor = await this.access.authorize(req, org, "automotive.settings.manage", true);
    return this.contacts.saveSettings(org, actor, parse(settingsInput, body));
  }

  @Get("leads")
  @Header("Cache-Control", "no-store, private")
  async list(@Req() req: AuthRequest, @Param("organizationId") rawOrg: string, @Query() query: unknown) {
    const org = parse(uuid, rawOrg);
    await this.access.authorize(req, org, "automotive.leads.read");
    return this.contacts.list(org, parse(leadListQuery, query));
  }

  @Get("leads/vehicles")
  @Header("Cache-Control", "no-store, private")
  async leadVehicles(@Req() req: AuthRequest, @Param("organizationId") rawOrg: string) {
    const org = parse(uuid, rawOrg);
    await this.access.authorize(req, org, "automotive.leads.read");
    return this.contacts.leadVehicles(org);
  }

  @Get("leads/:id")
  @Header("Cache-Control", "no-store, private")
  async detail(@Req() req: AuthRequest, @Param("organizationId") rawOrg: string, @Param("id") rawId: string) {
    const org = parse(uuid, rawOrg);
    await this.access.authorize(req, org, "automotive.leads.read");
    return this.contacts.detail(org, parse(uuid, rawId));
  }

  @Put("leads/:id")
  @Header("Cache-Control", "no-store, private")
  async update(@Req() req: AuthRequest, @Param("organizationId") rawOrg: string, @Param("id") rawId: string, @Body() body: unknown) {
    const org = parse(uuid, rawOrg);
    const actor = await this.access.authorize(req, org, "automotive.leads.manage", true);
    return this.contacts.change(org, parse(uuid, rawId), actor, parse(leadChangeInput, body));
  }
}

@Controller("public/automotive")
@UseFilters(ContactErrors)
export class PublicAutomotiveContactsController {
  constructor(@Inject(InventoryAccess) private readonly access: InventoryAccess, @Inject(AutomotiveContacts) private readonly contacts: AutomotiveContacts) {}

  @Get("settings")
  @Header("Cache-Control", "no-store")
  async settings(@Query("organization") rawOrg: string) {
    const org = parse(uuid, rawOrg);
    if (!(await this.access.publicOrganization(org))) return { settings: null };
    return { settings: await this.contacts.publicSettings(org) };
  }

  @Post("leads")
  @HttpCode(201)
  @Header("Cache-Control", "no-store")
  async submit(@Req() req: AuthRequest, @Body() body: unknown) {
    boundary(req, true);
    const input = parse(publicLeadInput, body);
    if (!(await this.access.publicOrganization(input.organizationId))) return { accepted: true };
    return this.contacts.submit(input);
  }
}
