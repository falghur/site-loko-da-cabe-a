import { ArgumentsHost, BadRequestException, Body, Catch, Controller, Delete, Get, Header, HttpCode, HttpException, Inject, Param, Patch, PayloadTooLargeException, Post, Put, Query, Req, UseFilters } from "@nestjs/common";
import { z } from "zod";
import type { Multipart } from "@fastify/multipart";
import { boundary, type AuthRequest } from "../../../core/auth/auth-request.js";
import { InventoryAccess } from "../inventory/access.js";
import { parse, uuid } from "../inventory/contracts.js";
import { appointmentChange, appointmentQuery, arrivalInput, AutomotiveExpansion, manualVisitInput, promotionInput, publicVisitInput, visitSettingsInput } from "./expansion.js";
import { SchoolAccess } from "../../martial-arts/content/access.js";
import { SchoolContent } from "../../martial-arts/content/service.js";
import { MAX_IMAGE_BYTES } from "../../../core/media/image-processing.js";
import { UpcomingArrivalMedia } from "./arrival-media.js";

type UploadRequest = AuthRequest & { isMultipart(): boolean; parts(options:{limits:{files:number;fields:number;parts:number;fileSize:number}}):AsyncIterable<Multipart> };

@Catch()
class ExpansionErrors {
  catch(error: unknown, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse<{ header(key: string, value: string): void; status(code: number): { send(value: unknown): void } }>();
    const status = error instanceof HttpException ? error.getStatus() : 503;
    const payload = error instanceof HttpException ? error.getResponse() : undefined;
    const message = typeof payload === "string" ? payload : payload && typeof payload === "object" && "message" in payload
      ? payload.message : "Agendamentos indisponíveis no momento.";
    response.header("Cache-Control", "no-store"); response.status(status).send({ erro: message });
  }
}

@Controller()
@UseFilters(ExpansionErrors)
export class AutomotiveExpansionController {
  constructor(@Inject(InventoryAccess) private readonly access: InventoryAccess, @Inject(AutomotiveExpansion) private readonly expansion: AutomotiveExpansion,
    @Inject(SchoolAccess) private readonly schools: SchoolAccess, @Inject(SchoolContent) private readonly schoolContent: SchoolContent,
    @Inject(UpcomingArrivalMedia) private readonly arrivalMedia: UpcomingArrivalMedia) {}

  @Get("admin/automotive/:organizationId/arrivals")
  @Header("Cache-Control", "no-store, private")
  async arrivals(@Req() req: AuthRequest, @Param("organizationId") raw: string) {
    const org = parse(uuid, raw); await this.access.authorizeEither(req, org, ["automotive.arrivals.read", "automotive.arrivals.manage"]);
    return { items: await this.expansion.arrivals(org) };
  }
  @Post("admin/automotive/:organizationId/arrivals")
  @Header("Cache-Control", "no-store, private")
  @HttpCode(201)
  async createArrival(@Req() req: AuthRequest, @Param("organizationId") raw: string, @Body() body: unknown) {
    const org = parse(uuid, raw), actor = await this.access.authorize(req, org, "automotive.arrivals.manage", true);
    return this.expansion.saveArrival(org, actor, parse(arrivalInput, body));
  }
  @Patch("admin/automotive/:organizationId/arrivals/:id")
  @Header("Cache-Control", "no-store, private")
  async editArrival(@Req() req: AuthRequest, @Param("organizationId") raw: string, @Param("id") rawId: string, @Body() body: unknown) {
    const org = parse(uuid, raw), actor = await this.access.authorize(req, org, "automotive.arrivals.manage", true);
    return this.expansion.saveArrival(org, actor, parse(arrivalInput, body), parse(uuid, rawId));
  }
  @Post("admin/automotive/:organizationId/arrivals/:id/convert")
  @Header("Cache-Control", "no-store, private")
  async convertArrival(@Req() req: AuthRequest, @Param("organizationId") raw: string, @Param("id") rawId: string) {
    const org = parse(uuid, raw), actor = await this.access.authorize(req, org, "automotive.vehicles.create", true);
    return this.expansion.convertArrival(org, parse(uuid, rawId), actor);
  }
  @Post("admin/automotive/:organizationId/arrivals/:id/archive")
  @Header("Cache-Control", "no-store, private")
  async archiveArrival(@Req() req: AuthRequest, @Param("organizationId") raw: string, @Param("id") rawId: string, @Body() rawBody: unknown) {
    const org = parse(uuid, raw), actor = await this.access.authorize(req, org, "automotive.arrivals.manage", true);
    const body = parse(z.strictObject({ revision: z.number().int().positive() }), rawBody);
    return this.expansion.archiveArrival(org, parse(uuid, rawId), actor, body.revision);
  }
  @Get("public/automotive/:organizationId/arrivals")
  @Header("Cache-Control", "no-store")
  async publicArrivals(@Param("organizationId") raw: string) {
    const org = parse(uuid, raw); if (!await this.access.publicOrganization(org)) return { items: [] };
    return { items: await this.expansion.arrivals(org, true) };
  }

  @Get("admin/automotive/:organizationId/arrivals/:arrivalId/photos")
  @Header("Cache-Control", "no-store, private")
  async arrivalPhotos(@Req() req: AuthRequest,@Param("organizationId") raw: string,@Param("arrivalId") rawId: string) {
    const org=parse(uuid,raw);await this.access.authorizeEither(req,org,["automotive.arrivals.read","automotive.arrivals.manage"]);
    return {items:await this.arrivalMedia.list(org,parse(uuid,rawId))};
  }
  @Post("admin/automotive/:organizationId/arrivals/:arrivalId/photos")
  @Header("Cache-Control", "no-store, private")
  @HttpCode(201)
  async uploadArrivalPhoto(@Req() req:UploadRequest,@Param("organizationId") raw:string,@Param("arrivalId") rawId:string,@Query() rawQuery:unknown) {
    const org=parse(uuid,raw),actor=await this.access.authorize(req,org,"automotive.arrivals.manage",true);
    const query=parse(z.strictObject({alt:z.string().trim().min(1).max(250),authorized:z.literal("true")}),rawQuery);
    if(!req.isMultipart())throw new BadRequestException("Envie uma imagem JPEG, PNG ou WebP.");
    let bytes:Buffer|undefined;
    for await(const part of req.parts({limits:{files:1,fields:0,parts:1,fileSize:MAX_IMAGE_BYTES+1}})){
      if(part.type!=="file"||part.fieldname!=="photo")throw new BadRequestException("O arquivo precisa usar o campo photo.");
      bytes=await part.toBuffer();if(part.file.truncated||bytes.length>MAX_IMAGE_BYTES)throw new PayloadTooLargeException("A foto deve ter até 12 MiB.");
    }
    if(!bytes)throw new BadRequestException("Selecione uma foto.");
    return {items:await this.arrivalMedia.upload(org,parse(uuid,rawId),actor,query.alt,bytes,query.authorized==="true")};
  }
  @Put("admin/automotive/:organizationId/arrivals/:arrivalId/photos/order")
  @Header("Cache-Control", "no-store, private")
  async reorderArrivalPhotos(@Req() req:AuthRequest,@Param("organizationId") raw:string,@Param("arrivalId") rawId:string,@Body() rawBody:unknown){
    const org=parse(uuid,raw);await this.access.authorize(req,org,"automotive.arrivals.manage",true);
    const {ids}=parse(z.strictObject({ids:z.array(uuid).max(20)}),rawBody);return {items:await this.arrivalMedia.reorder(org,parse(uuid,rawId),ids)};
  }
  @Patch("admin/automotive/:organizationId/arrivals/:arrivalId/photos/:photoId")
  @Header("Cache-Control", "no-store, private")
  async updateArrivalPhoto(@Req() req:AuthRequest,@Param("organizationId") raw:string,@Param("arrivalId") rawId:string,@Param("photoId") rawPhoto:string,@Body() rawBody:unknown){
    const org=parse(uuid,raw);await this.access.authorize(req,org,"automotive.arrivals.manage",true);
    const {alt}=parse(z.strictObject({alt:z.string().trim().min(1).max(250)}),rawBody);return {items:await this.arrivalMedia.updateAlt(org,parse(uuid,rawId),parse(uuid,rawPhoto),alt)};
  }
  @Delete("admin/automotive/:organizationId/arrivals/:arrivalId/photos/:photoId")
  @Header("Cache-Control", "no-store, private")
  async removeArrivalPhoto(@Req() req:AuthRequest,@Param("organizationId") raw:string,@Param("arrivalId") rawId:string,@Param("photoId") rawPhoto:string){
    const org=parse(uuid,raw);await this.access.authorize(req,org,"automotive.arrivals.manage",true);
    return {items:await this.arrivalMedia.remove(org,parse(uuid,rawId),parse(uuid,rawPhoto))};
  }
  @Get("public/automotive/:organizationId/arrivals/:arrivalId/photos/:photoId/:variant")
  @Header("Cache-Control", "public, max-age=3600")
  async publicArrivalPhoto(@Param("organizationId") raw:string,@Param("arrivalId") rawId:string,@Param("photoId") rawPhoto:string,@Param("variant") rawVariant:string){
    const org=parse(uuid,raw);if(!await this.access.publicOrganization(org))throw new HttpException("Foto não encontrada.",404);
    const variant=parse(z.enum(["main","medium","thumb"]),rawVariant);return this.arrivalMedia.image(org,parse(uuid,rawId),parse(uuid,rawPhoto),variant,true);
  }

  @Get("admin/automotive/:organizationId/visits/settings")
  @Header("Cache-Control", "no-store, private")
  async visitSettings(@Req() req: AuthRequest, @Param("organizationId") raw: string) {
    const org = parse(uuid, raw); await this.access.authorizeEither(req, org, ["automotive.visits.read", "automotive.visits.manage"]);
    return this.expansion.settings(org);
  }
  @Put("admin/automotive/:organizationId/visits/settings")
  @Header("Cache-Control", "no-store, private")
  async saveVisitSettings(@Req() req: AuthRequest, @Param("organizationId") raw: string, @Body() body: unknown) {
    const org = parse(uuid, raw), actor = await this.access.authorize(req, org, "automotive.visits.manage", true);
    return this.expansion.saveSettings(org, actor, parse(visitSettingsInput, body));
  }
  @Get("public/automotive/:organizationId/visits/settings")
  @Header("Cache-Control", "no-store")
  async publicVisitSettings(@Param("organizationId") raw: string) {
    const org = parse(uuid, raw); if (!await this.access.publicOrganization(org)) return { enabled: false };
    const { enabled, weekdays, openingTime, closingTime, durationMinutes, noticeHours, advanceDays, blockedDates } = await this.expansion.settings(org);
    return { enabled, weekdays, openingTime, closingTime, durationMinutes, noticeHours, advanceDays, blockedDates, timezone: "America/Sao_Paulo" };
  }
  @Post("public/automotive/:organizationId/visits")
  @Header("Cache-Control", "no-store")
  @HttpCode(201)
  async requestVisit(@Req() req: AuthRequest, @Param("organizationId") raw: string, @Body() body: unknown) {
    boundary(req, true); const org = parse(uuid, raw);
    if (!await this.access.publicOrganization(org)) return { accepted: true };
    return this.expansion.submitVisit(org, parse(publicVisitInput, body));
  }
  @Get("admin/automotive/:organizationId/visits")
  @Header("Cache-Control", "no-store, private")
  async listVisits(@Req() req: AuthRequest, @Param("organizationId") raw: string, @Query() query: unknown) {
    const org = parse(uuid, raw); await this.access.authorizeEither(req, org, ["automotive.visits.read", "automotive.visits.manage"]);
    return this.expansion.appointments(org, parse(appointmentQuery, query));
  }
  @Post("admin/automotive/:organizationId/visits")
  @Header("Cache-Control", "no-store, private")
  @HttpCode(201)
  async createVisit(@Req() req: AuthRequest, @Param("organizationId") raw: string, @Body() body: unknown) {
    const org = parse(uuid, raw), actor = await this.access.authorize(req, org, "automotive.visits.manage", true);
    return this.expansion.createManualVisit(org, actor, parse(manualVisitInput, body));
  }
  @Patch("admin/automotive/:organizationId/visits/:id")
  @Header("Cache-Control", "no-store, private")
  async changeVisit(@Req() req: AuthRequest, @Param("organizationId") raw: string, @Param("id") rawId: string, @Body() body: unknown) {
    const org = parse(uuid, raw), actor = await this.access.authorize(req, org, "automotive.visits.manage", true);
    return this.expansion.changeAppointment(org, parse(uuid, rawId), actor, parse(appointmentChange, body));
  }

  @Get("admin/:business/:organizationId/cross-promotion")
  @Header("Cache-Control", "no-store, private")
  async getPromotion(@Req() req: AuthRequest, @Param("business") rawBusiness: string, @Param("organizationId") rawOrg: string) {
    const org = parse(uuid, rawOrg), business = parse(z.enum(["automotive", "martial-arts"]), rawBusiness);
    if (business === "automotive") await this.access.authorizeEither(req, org, ["automotive.settings.read", "automotive.settings.manage"]);
    else await this.schools.authorizeEither(req, org, ["martial_arts.settings.read", "martial_arts.settings.manage"]);
    return this.expansion.promotion(business, org);
  }
  @Put("admin/:business/:organizationId/cross-promotion")
  @Header("Cache-Control", "no-store, private")
  async savePromotion(@Req() req: AuthRequest, @Param("business") rawBusiness: string, @Param("organizationId") rawOrg: string, @Body() body: unknown) {
    const org = parse(uuid, rawOrg), business = parse(z.enum(["automotive", "martial-arts"]), rawBusiness);
    const actor = business === "automotive"
      ? await this.access.authorize(req, org, "automotive.settings.manage", true)
      : await this.schools.authorize(req, org, "martial_arts.settings.manage", true);
    return this.expansion.savePromotion(business, org, actor, parse(promotionInput, body));
  }
  @Get("public/:business/:organizationId/cross-promotion")
  @Header("Cache-Control", "no-store")
  async publicPromotion(@Param("business") rawBusiness: string, @Param("organizationId") rawOrg: string) {
    const business = parse(z.enum(["automotive", "martial-arts"]), rawBusiness), org = parse(uuid, rawOrg);
    const available = business === "automotive" ? await this.access.publicOrganization(org)
      : (await this.schools.isSchool(org)) && Boolean((await this.schoolContent.settings(org))?.published);
    if (!available) return null;
    return this.expansion.promotion(business, org, true);
  }
}
