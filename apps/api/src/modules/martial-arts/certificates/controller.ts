import { BadRequestException, Body, Controller, ForbiddenException, Get, Header, Inject, Param, Post, Put, Query, Req, UseFilters } from "@nestjs/common";
import { safeEqual } from "@platform/auth-security/security";
import { z } from "zod";
import type { AuthRequest } from "../../../core/auth/auth-request.js";
import { cookie, requestHeader } from "../../../core/auth/auth-request.js";
import { SchoolAccess } from "../content/access.js";
import { SchoolErrors } from "../content/controller.js";
import { uuid } from "../content/contracts.js";
import { PortalAuth } from "../portal/auth.service.js";
import { PortalErrors } from "../portal/controller.js";
import { receiptInput, revocationInput, templateInput } from "./contracts.js";
import { SchoolCertificates } from "./service.js";

function portalOrigin(request: AuthRequest) {
  const bridge = process.env.AUTH_BRIDGE_KEY ?? "";
  const origin = process.env.MARTIAL_ARTS_APP_ORIGIN ?? "";
  if (!/^[A-Za-z0-9_-]{43}$/.test(bridge) || !safeEqual(requestHeader(request, "x-auth-bridge") ?? "", bridge)) throw new ForbiddenException("Solicitação não autorizada.");
  try {
    const parsed = new URL(origin);
    const local = parsed.hostname === "localhost" || parsed.hostname.endsWith(".localhost") || parsed.hostname === "127.0.0.1";
    if (parsed.origin !== origin || parsed.pathname !== "/" || parsed.search || parsed.hash || parsed.username || parsed.password || !["https:", ...(local ? ["http:"] : [])].includes(parsed.protocol)) throw new Error();
    return parsed.protocol === "https:";
  } catch { throw new ForbiddenException("Portal indisponível."); }
}

function parse<T>(schema: { safeParse(value: unknown): { success: true; data: T } | { success: false; error: { issues: Array<{ message: string }> } } }, body: unknown): T {
  const result = schema.safeParse(body);
  if (result.success) return result.data;
  throw new BadRequestException(result.error.issues.map(issue => issue.message).join(" "));
}

@Controller("admin/martial-arts/:organizationId/certificates")
@UseFilters(SchoolErrors)
export class AdminSchoolCertificatesController {
  constructor(@Inject(SchoolAccess) private readonly access: SchoolAccess, @Inject(SchoolCertificates) private readonly certificates: SchoolCertificates) {}
  private async linkAccess(request:AuthRequest,org:string,write:boolean){
    await this.access.authorize(request,org,"martial_arts.certificates.read");
    await this.access.authorize(request,org,"martial_arts.graduation.manage",write);
    return this.access.authorize(request,org,"martial_arts.certificates.manage",write);
  }
  @Get(":id/progression") @Header("Cache-Control","no-store, private")
  async links(@Req() request:AuthRequest,@Param("organizationId") raw:string,@Param("id") id:string){
    const org=parse(uuid,raw);
    await this.linkAccess(request,org,false);
    return this.certificates.progression(org,parse(uuid,id));
  }
  @Put(":id/progression") @Header("Cache-Control","no-store, private")
  async link(@Req() request:AuthRequest,@Param("organizationId") raw:string,@Param("id") id:string,@Body() body:unknown){
    const org=parse(uuid,raw),actor=await this.linkAccess(request,org,true);
    const input=parse(z.strictObject({revision:z.number().int().nonnegative(),progression:uuid.nullable()}),body);
    return this.certificates.progression(org,parse(uuid,id),{actor,...input});
  }
  @Get("templates") @Header("Cache-Control", "no-store, private")
  async templates(@Req() request: AuthRequest, @Param("organizationId") raw: string) {
    const org = parse(uuid, raw); await this.access.authorize(request, org, "martial_arts.certificates.read"); return this.certificates.templates(org);
  }
  @Get("events") @Header("Cache-Control", "no-store, private")
  async events(@Req() request: AuthRequest, @Param("organizationId") raw: string) {
    const org = parse(uuid, raw); await this.access.authorize(request, org, "martial_arts.certificates.read"); return this.certificates.events(org);
  }
  @Get("events/:eventId/eligible") @Header("Cache-Control", "no-store, private")
  async eligible(@Req() request: AuthRequest, @Param("organizationId") raw: string, @Param("eventId") eventId: string, @Query("type") type: string) {
    const org = parse(uuid, raw); await this.access.authorize(request, org, "martial_arts.certificates.read");
    const certificateType = parse(z.enum(["participation", "completion"]), type);
    return this.certificates.eligibleStudents(org, parse(uuid, eventId), certificateType);
  }
  @Get() @Header("Cache-Control", "no-store, private")
  async list(@Req() request: AuthRequest, @Param("organizationId") raw: string) {
    const org = parse(uuid, raw); await this.access.authorize(request, org, "martial_arts.certificates.read"); return this.certificates.certificates(org);
  }
  @Post("templates")
  async createTemplate(@Req() request: AuthRequest, @Param("organizationId") raw: string, @Body() body: unknown) {
    const org = parse(uuid, raw); const actor = await this.access.authorize(request, org, "martial_arts.certificates.manage", true);
    return this.certificates.saveTemplate(org, actor, null, parse(templateInput, body));
  }
  @Put("templates/:id")
  async updateTemplate(@Req() request: AuthRequest, @Param("organizationId") raw: string, @Param("id") rawId: string, @Body() body: unknown) {
    const org = parse(uuid, raw); const actor = await this.access.authorize(request, org, "martial_arts.certificates.manage", true);
    return this.certificates.saveTemplate(org, actor, parse(uuid, rawId), parse(templateInput, body));
  }
  @Get("receipts") @Header("Cache-Control","private, no-store")
  async receipts(@Req() req:AuthRequest,@Param("organizationId") raw:string,@Query() query:unknown){
    const org=parse(uuid,raw);
    await this.access.authorize(req,org,"martial_arts.certificates.read");
    const {studentId,term,page}=parse(z.strictObject({studentId:uuid.optional(),term:z.string().trim().max(100).default(""),page:z.coerce.number().int().min(1).max(10000).default(1)}),query);
    const exams=await this.access.authorize(req,org,"martial_arts.exams.read").then(()=>true).catch((e:unknown)=>{
      if(e instanceof ForbiddenException)return false;
      throw e;
    });
    const levels=exams&&await this.access.authorize(req,org,"martial_arts.graduation.read").then(()=>true).catch((e:unknown)=>{
      if(e instanceof ForbiddenException)return false;
      throw e;
    });
    return this.certificates.receipts(org,studentId,term,page,exams,levels);
  }

  @Post("receipts")
  async receipt(@Req() req:AuthRequest,@Param("organizationId") raw:string,@Body() body:unknown){
    const org=parse(uuid,raw);
    await this.access.authorize(req,org,"martial_arts.certificates.read");
    const actor=await this.access.authorize(req,org,"martial_arts.certificates.manage",true);
    const input=parse(receiptInput,body);
    if(input.kind==="exam")await this.access.authorize(req,org,"martial_arts.exams.read");
    return this.certificates.recordReceipt(org,actor,input);
  }

  @Post("issue")
  async issue(@Req() request: AuthRequest, @Param("organizationId") raw: string) {
    await this.access.authorize(request,parse(uuid,raw),"martial_arts.certificates.manage",true);
    throw new ForbiddenException("Emissão desativada. Registre apenas o recebimento.");
  }
  @Put(":id/revoke")
  async revoke(@Req() request: AuthRequest, @Param("organizationId") raw: string, @Param("id") rawId: string, @Body() body: unknown) {
    const org = parse(uuid, raw); const actor = await this.access.authorize(request, org, "martial_arts.certificates.manage", true);
    return this.certificates.revoke(org, parse(uuid, rawId), actor, parse(revocationInput, body));
  }
  @Get(":id/pdf") @Header("Cache-Control", "no-store, private") @Header("X-Robots-Tag", "noindex, nofollow")
  async pdf(@Req() request: AuthRequest, @Param("organizationId") raw: string, @Param("id") rawId: string) {
    const org = parse(uuid, raw); await this.access.authorize(request, org, "martial_arts.certificates.read"); return this.certificates.adminPdf(org, parse(uuid, rawId));
  }
}

@Controller("portal")
@UseFilters(PortalErrors)
export class PortalSchoolCertificatesController {
  constructor(@Inject(PortalAuth) private readonly auth: PortalAuth, @Inject(SchoolCertificates) private readonly certificates: SchoolCertificates) {}
  private async student(request: AuthRequest, raw: string) {
    const secure = portalOrigin(request);
    const studentId = parse(uuid, raw);
    const { row } = await this.auth.session(cookie(request, `${secure ? "__Host-" : ""}martial_portal_session`));
    const dependent = (await this.auth.dependents(row.userId)).dependents.find(item => item.id === studentId);
    if (!dependent?.academicAccess) throw new ForbiddenException("Acesso acadêmico não autorizado.");
    return { organizationId: await this.auth.organizationId(), studentId };
  }
  @Get("dependents/:studentId/certificates") @Header("Cache-Control", "no-store, private")
  async list(@Req() request: AuthRequest, @Param("studentId") raw: string) {
    const { organizationId, studentId } = await this.student(request, raw); return this.certificates.portalCertificates(organizationId, studentId);
  }
  @Get("dependents/:studentId/certificates/:certificateId/pdf") @Header("Cache-Control", "no-store, private") @Header("X-Robots-Tag", "noindex, nofollow")
  async pdf(@Req() request: AuthRequest, @Param("studentId") raw: string, @Param("certificateId") rawId: string) {
    const { organizationId, studentId } = await this.student(request, raw); return this.certificates.portalPdf(organizationId, studentId, parse(uuid, rawId));
  }
}

@Controller("public/martial-arts/certificates")
@UseFilters(SchoolErrors)
export class PublicSchoolCertificatesController {
  constructor(@Inject(SchoolCertificates) private readonly certificates: SchoolCertificates) {}
  @Get(":token") @Header("Cache-Control", "no-store, max-age=0") @Header("X-Robots-Tag", "noindex, nofollow") @Header("Referrer-Policy", "no-referrer")
  async verify(@Req() request: AuthRequest, @Param("token") token: string) {
    const bridge = process.env.AUTH_BRIDGE_KEY ?? "";
    const origin = process.env.MARTIAL_ARTS_APP_ORIGIN ?? "";
    if (!/^[A-Za-z0-9_-]{43}$/.test(bridge) || !safeEqual(requestHeader(request, "x-auth-bridge") ?? "", bridge) || requestHeader(request, "origin") !== origin) {
      throw new ForbiddenException("Solicitação não autorizada.");
    }
    return this.certificates.verify(token, requestHeader(request, "x-auth-address") ?? "unknown");
  }
}
