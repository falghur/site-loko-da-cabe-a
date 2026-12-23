import { z } from "zod";
import type { Multipart } from "@fastify/multipart";
import { MAX_IMAGE_BYTES } from "../../../core/media/image-processing.js";
import { AutomotiveBrandingMedia, brandingSlot, brandingVariant } from "./branding-media.js";
import { ArgumentsHost, BadRequestException, Body, Catch, Controller, Delete, Get, Header, HttpCode, HttpException, Inject, NotFoundException, Param, PayloadTooLargeException, Post, Put, Query, Req, ServiceUnavailableException, UseFilters } from "@nestjs/common";
import { boundary } from "../../../core/auth/auth-request.js";
import type { AuthRequest } from "../../../core/auth/auth-request.js";
import { InventoryAccess } from "../inventory/access.js";
import { parse } from "../inventory/contracts.js";
import { AutomotiveContacts } from "./service.js";
import { leadChangeInput, leadListQuery, publicLeadInput, settingsInput, uuid } from "./contracts.js";

type MediaRequest = AuthRequest & {
  isMultipart(): boolean;
  parts(options: { limits: { files: number; fields: number; parts: number; fileSize: number } }): AsyncIterable<Multipart>;
};
const publishInput = z.strictObject({
  id: uuid.optional(), revision: z.coerce.number().int().min(0).max(2147483646),
  alt: z.string().trim().min(1).max(250), authorized: z.literal("true"),
});
const removeInput = z.strictObject({ id: uuid, revision: z.coerce.number().int().min(1).max(2147483647) });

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
  constructor(@Inject(InventoryAccess) private readonly access: InventoryAccess, @Inject(AutomotiveContacts) private readonly contacts: AutomotiveContacts,
    @Inject(AutomotiveBrandingMedia) private readonly branding: AutomotiveBrandingMedia) {}

  @Get("notifications") @Header("Cache-Control", "no-store, private")
  async notifications(@Req() req: AuthRequest, @Param("organizationId") raw: string) {
    const org = parse(uuid, raw);
    const permissions = await this.access.notificationPermissions(req, org);
    const actor=permissions.includes("automotive.deals.manage")?await this.access.authorize(req,org,"automotive.deals.manage"):undefined;
    return this.contacts.notifications(org, permissions,actor);
  }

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

  private activeUploads = 0;

  @Get("settings/branding")
  @Header("Cache-Control", "no-store, private")
  async brandingList(@Req() req: AuthRequest, @Param("organizationId") rawOrg: string) {
    const org = parse(uuid, rawOrg);
    await this.access.authorizeEither(req, org, ["automotive.settings.read", "automotive.settings.manage"]);
    return this.branding.list(org);
  }

  @Get("settings/branding/:slot/:variant")
  @Header("Cache-Control", "no-store, private")
  async brandingPreview(@Req() req: AuthRequest, @Param("organizationId") rawOrg: string,
    @Param("slot") rawSlot: string, @Param("variant") rawVariant: string, @Query("id") rawId: string) {
    const org = parse(uuid, rawOrg);
    await this.access.authorizeEither(req, org, ["automotive.settings.read", "automotive.settings.manage"]);
    const slot = parse(brandingSlot, rawSlot);
    const id = parse(uuid, rawId);
    const images = await this.branding.list(org);
    if (!images.some((image) => image.slot === slot && image.id === id)) throw new NotFoundException("Imagem não encontrada.");
    return this.branding.image(org, id, parse(brandingVariant, rawVariant));
  }

  @Post("settings/branding/:slot")
  @Header("Cache-Control", "no-store, private")
  async publishBranding(@Req() req: MediaRequest, @Param("organizationId") rawOrg: string,
    @Param("slot") rawSlot: string, @Query() query: unknown) {
    const org = parse(uuid, rawOrg);
    const actor = await this.access.authorize(req, org, "automotive.settings.manage", true);
    const slot = parse(brandingSlot, rawSlot);
    const input = parse(publishInput, query);
    if (!req.isMultipart()) throw new BadRequestException("Selecione uma imagem.");
    if (this.activeUploads >= 2) throw new ServiceUnavailableException("Envios ocupados. Tente novamente.");
    this.activeUploads++;
    try {
      let bytes: Buffer | undefined;
      for await (const part of req.parts({ limits: { files: 1, fields: 0, parts: 2, fileSize: MAX_IMAGE_BYTES + 1 } })) {
        if (part.type !== "file" || part.fieldname !== "photo") throw new BadRequestException("Envie uma imagem.");
        bytes = await part.toBuffer();
        if (bytes.length > MAX_IMAGE_BYTES || part.file.truncated) throw new PayloadTooLargeException("Imagem acima de 12 MiB.");
      }
      if (!bytes) throw new BadRequestException("Selecione uma imagem.");
      return this.branding.publish(org, slot, actor, input.revision, input.id, input.alt, bytes);
    } catch (error) {
      if (error && typeof error === "object" && "code" in error && error.code === "FST_REQ_FILE_TOO_LARGE") {
        throw new PayloadTooLargeException("Imagem acima de 12 MiB.");
      }
      throw error;
    } finally { this.activeUploads--; }
  }

  @Delete("settings/branding/:slot")
  @Header("Cache-Control", "no-store, private")
  async removeBranding(@Req() req: AuthRequest, @Param("organizationId") rawOrg: string,
    @Param("slot") rawSlot: string, @Query() query: unknown) {
    const org = parse(uuid, rawOrg);
    await this.access.authorize(req, org, "automotive.settings.manage", true);
    const input = parse(removeInput, query);
    return this.branding.remove(org, parse(brandingSlot, rawSlot), input.id, input.revision);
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
  constructor(@Inject(InventoryAccess) private readonly access: InventoryAccess, @Inject(AutomotiveContacts) private readonly contacts: AutomotiveContacts,
    @Inject(AutomotiveBrandingMedia) private readonly branding: AutomotiveBrandingMedia) {}

  @Get("settings")
  @Header("Cache-Control", "no-store")
  async settings(@Query("organization") rawOrg: string) {
    const org = parse(uuid, rawOrg);
    if (!(await this.access.publicOrganization(org))) return { settings: null, images: [] };
    const [settings, images] = await Promise.all([this.contacts.publicSettings(org), this.branding.list(org)]);
    return { settings, images };
  }

  @Get("branding/:id/:variant")
  @Header("Cache-Control", "no-store")
  @Header("X-Content-Type-Options", "nosniff")
  async brandingImage(@Query("organization") rawOrg: string, @Param("id") id: string, @Param("variant") variant: string) {
    const org = parse(uuid, rawOrg);
    if (!(await this.access.publicOrganization(org))) throw new NotFoundException("Imagem não encontrada.");
    return this.branding.image(org, parse(uuid, id), parse(brandingVariant, variant));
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
