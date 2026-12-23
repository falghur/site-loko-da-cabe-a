import {StoreCatalog} from "../store/catalog.js";
import {AttendanceWindows} from '../attendance/windows.js';
import {studentInput} from "../training-library/community.js";
import {CurricularAssessments} from "../academic-assessments/curricular.js";
import {Curricula} from "../training-library/curricula.js";
import {
  ArgumentsHost, BadRequestException, Body, Catch, Controller, ForbiddenException, Get, Header, HttpCode,
  HttpException, Inject, NotFoundException, Param, Post, Put, Query, Req, Res, UseFilters,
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
import { experienceInput, PortalAnnouncements, announcementAudienceInput, announcementSettingsInput } from "./announcements.service.js";
import { z } from "zod";
import { PortalPush, deviceInput, pushSettingsInput, removeInput } from "./push/service.js";
import { TrainingLibrary } from "../training-library/service.js";
import { TrainingRoutines } from "../training-library/routines.service.js";
import {
  cardVerification, changePortalAccountStatus, createPortalInvitationBatch, createPortalRecovery, portalActivation,
  portalInvitationToken, recoveryRequest, portalLogin, portalPasswordChange, portalRecovery, portalContractRequest,
  approvePortalContractRequest, rejectPortalContractRequest,
} from "./contracts.js";

type Reply = { header(name: string, value: string | string[]): void; status(code: number): Reply; send(body?: unknown): void };

@Catch()
export class PortalErrors {
  catch(error: unknown, host: ArgumentsHost) {
    if (!(error instanceof HttpException)) {
      const cause = error instanceof Error && error.cause instanceof Error ? error.cause : error;
      const detail = cause instanceof Error ? cause as Error & { code?: string; constraint?: string } : null;
      console.error("Falha interna em rota do portal:", detail?.name ?? "erro desconhecido", detail?.code ?? "", detail?.constraint ?? "");
    }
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
  constructor(@Inject(SchoolAccess) private readonly access: SchoolAccess, @Inject(PortalAccess) private readonly service: PortalAccess,
    @Inject(PortalAuth) private readonly auth: PortalAuth, @Inject(PortalAnnouncements) private readonly announcements: PortalAnnouncements, @Inject(PortalPush) private readonly push: PortalPush) {}

  @Get("push-settings") @Header("Cache-Control", "no-store, private")
  async pushSettings(@Req() request: AuthRequest, @Param("organizationId") raw: string) {
    const org = parse(uuid, raw);
    await this.access.authorize(request, org, "martial_arts.portal.manage");
    return this.push.settings(org);
  }

  @Put("push-settings") @Header("Cache-Control", "no-store, private")
  async savePushSettings(@Req() request: AuthRequest, @Param("organizationId") raw: string, @Body() body: unknown) {
    const org = parse(uuid, raw);
    await this.access.authorize(request, org, "martial_arts.portal.manage", true);
    return this.push.saveSettings(org, readJson(pushSettingsInput, body));
  }

  @Get("feedback") @Header("Cache-Control","no-store, private")
  async feedback(@Req() req:AuthRequest,@Param("organizationId") raw:string){
    const org=parse(uuid,raw);
    await this.access.authorize(req,org,"martial_arts.portal.manage");
    return this.announcements.feedback(org);
  }
  @Post("feedback") @Header("Cache-Control","no-store, private")
  async review(@Req() req:AuthRequest,@Param("organizationId") raw:string,@Body() body:unknown){
    const org=parse(uuid,raw);
    const actor=await this.access.authorize(req,org,"martial_arts.portal.manage",true);
    return this.announcements.review(org,parse(z.strictObject({id:uuid}),body).id,actor);
  }
  @Get("announcements") @Header("Cache-Control", "no-store, private")
  async announcementsList(@Req() request: AuthRequest, @Param("organizationId") raw: string) {
    const org = parse(uuid, raw); await this.access.authorize(request, org, "martial_arts.portal.manage");
    return this.announcements.list(org, (await this.access.notificationPermissions(request,org)).includes("martial_arts.charges.read"));
  }

  @Get("announcements/audience-options") @Header("Cache-Control", "no-store, private")
  async announcementAudienceOptions(@Req() request: AuthRequest, @Param("organizationId") raw: string) {
    const org = parse(uuid, raw); await this.access.authorize(request, org, "martial_arts.portal.manage");
    return this.announcements.audienceOptions(org);
  }

  @Post("announcements/preview") @Header("Cache-Control", "no-store, private")
  async announcementsPreview(@Req() request: AuthRequest, @Param("organizationId") raw: string, @Body() body: unknown) {
    const org = parse(uuid, raw); await this.access.authorize(request, org, "martial_arts.portal.manage");
    return this.announcements.preview(org, readJson(announcementAudienceInput, body), (await this.access.notificationPermissions(request,org)).includes("martial_arts.charges.read"));
  }

  @Post("announcements") @Header("Cache-Control", "no-store, private")
  async announcementCreate(@Req() request: AuthRequest, @Param("organizationId") raw: string, @Body() body: unknown) {
    const org = parse(uuid, raw); const actor = await this.access.authorize(request, org, "martial_arts.portal.manage", true);
    return this.announcements.save(org, actor, null, body, (await this.access.notificationPermissions(request,org)).includes("martial_arts.charges.read"));
  }

  @Put("announcements/:announcementId") @Header("Cache-Control", "no-store, private")
  async announcementUpdate(@Req() request: AuthRequest, @Param("organizationId") raw: string, @Param("announcementId") rawId: string, @Body() body: unknown) {
    const org = parse(uuid, raw); const actor = await this.access.authorize(request, org, "martial_arts.portal.manage", true);
    return this.announcements.save(org, actor, parse(uuid, rawId), body, (await this.access.notificationPermissions(request,org)).includes("martial_arts.charges.read"));
  }

  @Post("announcements/:announcementId/contact") @Header("Cache-Control","no-store, private")
  async openManualContact(@Req() request:AuthRequest,@Param("organizationId") raw:string,@Param("announcementId") id:string,@Body() body:unknown){
    const org=parse(uuid,raw);
    const actor=await this.access.authorize(request,org,"martial_arts.portal.manage",true);
    await this.access.authorize(request,org,"martial_arts.students.read");
    const {revision}=readJson(z.strictObject({revision:z.number().int().positive()}),body);
    return this.announcements.manualContact(org,parse(uuid,id),actor,revision);
  }

  @Post("announcements/:announcementId/publish") @Header("Cache-Control", "no-store, private")
  async announcementPublish(@Req() request: AuthRequest, @Param("organizationId") raw: string, @Param("announcementId") rawId: string, @Body() body: unknown) {
    const org = parse(uuid, raw); await this.access.authorize(request, org, "martial_arts.portal.manage", true);
    const input = readJson(z.object({ revision: z.number().int().positive() }), body);
    return this.announcements.publish(org, parse(uuid, rawId), input.revision, (await this.access.notificationPermissions(request,org)).includes("martial_arts.charges.read"));
  }

  @Post("announcements/:announcementId/archive") @Header("Cache-Control", "no-store, private")
  async announcementArchive(@Req() request: AuthRequest, @Param("organizationId") raw: string, @Param("announcementId") rawId: string, @Body() body: unknown) {
    const org = parse(uuid, raw); await this.access.authorize(request, org, "martial_arts.portal.manage", true);
    const input = readJson(z.object({ revision: z.number().int().positive() }), body);
    return this.announcements.archive(org, parse(uuid, rawId), input.revision);
  }

  @Get("announcement-settings") @Header("Cache-Control", "no-store, private")
  async announcementSettings(@Req() request: AuthRequest, @Param("organizationId") raw: string) {
    const org = parse(uuid, raw); await this.access.authorize(request, org, "martial_arts.portal.manage");
    return this.announcements.settings(org);
  }

  @Put("announcement-settings") @Header("Cache-Control", "no-store, private")
  async announcementSettingsSave(@Req() request: AuthRequest, @Param("organizationId") raw: string, @Body() body: unknown) {
    const org = parse(uuid, raw); await this.access.authorize(request, org, "martial_arts.portal.manage", true);
    return this.announcements.saveSettings(org, readJson(announcementSettingsInput, body));
  }

  @Get("contract-requests") @Header("Cache-Control", "no-store, private")
  async contractRequests(@Req() request: AuthRequest, @Param("organizationId") raw: string) {
    const org = parse(uuid, raw);
    await this.access.authorize(request, org, "martial_arts.portal.manage");
    return this.auth.adminContractRequests(org);
  }

  @Post("contract-requests/:requestId/approve") @Header("Cache-Control", "no-store, private")
  async approveContractRequest(@Req() request: AuthRequest, @Param("organizationId") raw: string, @Param("requestId") rawId: string, @Body() body: unknown) {
    const org = parse(uuid, raw);
    const actor = await this.access.authorize(request, org, "martial_arts.portal.manage", true);
    await this.access.authorize(request, org, "martial_arts.enrollments.manage", true);
    await this.access.authorize(request, org, "martial_arts.charges.manage", true);
    const input = readJson(approvePortalContractRequest, body);
    return this.auth.decideContractRequest(org, actor, parse(uuid, rawId), input.revision, input.agreement);
  }

  @Post("contract-requests/:requestId/reject") @Header("Cache-Control", "no-store, private")
  async rejectContractRequest(@Req() request: AuthRequest, @Param("organizationId") raw: string, @Param("requestId") rawId: string, @Body() body: unknown) {
    const org = parse(uuid, raw);
    const actor = await this.access.authorize(request, org, "martial_arts.portal.manage", true);
    const input = readJson(rejectPortalContractRequest, body);
    return this.auth.decideContractRequest(org, actor, parse(uuid, rawId), input.revision, null);
  }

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

@Controller("public/martial-arts/cards")
@UseFilters(PortalErrors)
export class PublicStudentCardController {
  constructor(@Inject(PortalAuth) private readonly auth: PortalAuth) {}

  @Post("verify") @HttpCode(200)
  @Header("Cache-Control", "private, no-store")
  @Header("X-Robots-Tag", "noindex, nofollow")
  async verify(@Req() request: AuthRequest, @Body() raw: unknown) {
    bridge(request, true);
    const { code } = readJson(cardVerification, raw);
    return this.auth.verifyCard(code, requestHeader(request, "x-auth-address") ?? "unknown");
  }
}

@Controller("portal")
@UseFilters(PortalErrors)
export class PortalController {
  constructor(@Inject(StoreCatalog) private readonly store:StoreCatalog,@Inject(AttendanceWindows) private readonly windows:AttendanceWindows,@Inject(PortalAuth) private readonly auth: PortalAuth, @Inject(PortalAnnouncements) private readonly announcements: PortalAnnouncements,
    @Inject(CurricularAssessments) private readonly curricularAssessments: CurricularAssessments,
    @Inject(Curricula) private readonly curricula: Curricula,
    @Inject(TrainingLibrary) private readonly trainingLibrary: TrainingLibrary,
    @Inject(TrainingRoutines) private readonly trainingRoutines: TrainingRoutines, @Inject(PortalPush) private readonly push: PortalPush) {}

  @Get("push/settings") @Header("Cache-Control", "no-store, private")
  async devicePushSettings(@Req() request: AuthRequest) {
    const secure = bridge(request);
    const { row } = await this.auth.session(cookie(request, portalCookie(secure, "session")));
    return this.push.deviceSettings(await this.auth.organizationId(), row.userId, row.id);
  }

  @Post("push/register") @Header("Cache-Control", "no-store, private")
  async registerPush(@Req() request: AuthRequest, @Body() body: unknown) {
    const secure = bridge(request, true);
    const { row, csrf: token } = await this.auth.session(cookie(request, portalCookie(secure, "session")));
    csrf(request, token);
    return this.push.register(await this.auth.organizationId(), row.userId, row.id, readJson(deviceInput, body));
  }

  @Post("push/remove") @Header("Cache-Control", "no-store, private")
  async removePush(@Req() request: AuthRequest, @Body() body: unknown) {
    const secure = bridge(request, true);
    const { row, csrf: token } = await this.auth.session(cookie(request, portalCookie(secure, "session")));
    csrf(request, token);
    return this.push.remove(await this.auth.organizationId(), row.userId, row.id, readJson(removeInput, body).endpoint);
  }

  private async libraryStudent(request: AuthRequest, rawId: string) {
    const secure = bridge(request); const { row } = await this.auth.session(cookie(request, portalCookie(secure, "session")));
    const studentId = parse(uuid, rawId);
    const dependent = (await this.auth.dependents(row.userId)).dependents.find((item) => item.id === studentId);
    if (!dependent || !dependent.academicAccess) throw new NotFoundException("Biblioteca não disponível.");
    return { organizationId: await this.auth.organizationId(), studentId, dependent, userId: row.userId };
  }

  @Get("curricula/:studentId") @Header("Cache-Control","private,no-store")
  async curriculum(@Req() request: AuthRequest,@Param("studentId") raw:string) {
    const {organizationId,studentId,userId}=await this.libraryStudent(request,raw);
    return {technical:await this.curricularAssessments.summary(organizationId,studentId),...await this.curricula.portal(organizationId,studentId,userId),canRecord:await this.auth.isStudentAccount(userId,studentId)};
  }
  @Post("curricula/:studentId/:plan/:item")
  async consult(@Req() request: AuthRequest,@Param("studentId") raw:string,@Param("plan") id:string,@Param("item") item:string){
    const {organizationId,studentId,actor}=await this.trainingRoutineActor(request,raw);
    return this.curricula.view(organizationId,studentId,actor,parse(uuid,id),parse(uuid,item));
  }

  @Get("training-library/:studentId") @Header("Cache-Control", "no-store, private")
  async trainingLibraryList(@Req() request: AuthRequest, @Param("studentId") rawId: string) {
    const { organizationId, studentId, dependent, userId } = await this.libraryStudent(request, rawId);
    const data=await this.trainingLibrary.listForStudent(organizationId,userId,studentId,dependent.academicAccess);
    return {...data,study:await this.trainingLibrary.studyList(organizationId,studentId,"material",data.items.map(i=>i.id))};
  }

  @Get("training-library/:studentId/materials/:materialId/assets/:assetId/:kind") @Header("Cache-Control", "no-store, private")
  async trainingLibraryAsset(@Req() request: AuthRequest, @Param("studentId") rawId: string,
    @Param("materialId") rawMaterialId: string, @Param("assetId") rawAssetId: string, @Param("kind") kind: string,
    @Res() reply: Reply) {
    const { organizationId, studentId, dependent, userId } = await this.libraryStudent(request, rawId);
    if (kind !== "thumbnail" && kind !== "content") throw new NotFoundException("Arquivo não encontrado.");
    const data = await this.trainingLibrary.studentAsset(organizationId, studentId, parse(uuid, rawMaterialId),
      parse(uuid, rawAssetId), dependent.academicAccess, kind === "thumbnail", requestHeader(request, "range"), userId);
    reply.header("X-Content-Type-Options", "nosniff");
    reply.header("Content-Security-Policy", "default-src 'none'; sandbox");
    if ("headers" in data) {
      for (const [name, value] of Object.entries(data.headers)) reply.header(name, String(value));
      return reply.status(data.status).send(data.stream);
    }
    if ("getStream" in data) return reply.send(data);
    const file = data as { stream: import("node:fs").ReadStream; type: string; length: number };
    reply.header("Content-Type", file.type);
    reply.header("Content-Length", String(file.length));
    reply.header("Content-Disposition", kind === "thumbnail" ? "inline" : `attachment; filename="arquivo"`);
    return reply.send(file.stream);
  }

  @Get("training-routines/:studentId") @Header("Cache-Control", "no-store, private")
  async trainingRoutinesList(@Req() request: AuthRequest, @Param("studentId") rawId: string) {
    const { organizationId, studentId, dependent, userId } = await this.libraryStudent(request, rawId);
    const canRecord = await this.auth.isStudentAccount(userId, studentId);
    const data=await this.trainingRoutines.portalData(organizationId,studentId,dependent.academicAccess,canRecord);
    return {...data,study:await this.trainingLibrary.studyList(organizationId,studentId,"routine",data.routines.map(i=>String(i.id)))};
  }

  @Post("study/:studentId/:material") @Header("Cache-Control","no-store, private")
  async interact(@Req() request:AuthRequest,@Param("studentId") raw:string,@Param("material") id:string,@Body() body:unknown){
    const {organizationId,studentId,actor}=await this.trainingRoutineActor(request,raw);
    return this.trainingLibrary.studentInteraction(organizationId,parse(uuid,id),studentId,actor,parse(studentInput,body));
  }
  @Post("experience/:studentId") @Header("Cache-Control","no-store, private")
  async experience(@Req() request:AuthRequest,@Param("studentId") raw:string,@Body() body:unknown){
    const {organizationId,studentId,actor}=await this.trainingRoutineActor(request,raw);
    return this.announcements.experience(organizationId,studentId,actor,parse(experienceInput,body));
  }
  @Post("referrals/:studentId") @Header("Cache-Control","no-store, private")
  async referral(@Req() request:AuthRequest,@Param("studentId") raw:string,@Body() body:unknown){
    const {organizationId,studentId}=await this.trainingRoutineActor(request,raw);
    return this.trainingLibrary.referral(organizationId,studentId,parse(z.strictObject({action:z.enum(["get","create","revoke"])}),body).action);
  }
  @Post("study/:studentId") @Header("Cache-Control","no-store, private")
  async study(@Req() request:AuthRequest,@Param("studentId") raw:string,@Body() body:unknown){
    const {organizationId,studentId,actor}=await this.trainingRoutineActor(request,raw);
    const {kind,id,action}=parse(z.object({kind:z.enum(["material","routine"]),id:uuid,action:z.enum(["visit","save","remove"])}),body);
    if(kind==="material")await this.trainingLibrary.readForStudent(organizationId,actor,studentId,true,id);
    else if(!(await this.trainingRoutines.portalData(organizationId,studentId,true,true)).routines.some(r=>r.id===id))throw new NotFoundException();
    return this.trainingLibrary.studyAction(organizationId,studentId,kind,id,action);
  }

  private async trainingRoutineActor(request: AuthRequest, rawId: string) {
    const secure = bridge(request, true);
    const { row, csrf: token } = await this.auth.session(cookie(request, portalCookie(secure, "session")));
    csrf(request, token);
    const studentId = parse(uuid, rawId);
    const dependent = (await this.auth.dependents(row.userId)).dependents.find((item) => item.id === studentId);
    if (!dependent?.academicAccess) throw new NotFoundException("Rotina não encontrada.");
    if (!await this.auth.isStudentAccount(row.userId, studentId)) throw new ForbiddenException("Somente o aluno pode registrar a própria prática.");
    return { organizationId: await this.auth.organizationId(), studentId, actor: row.userId };
  }

  @Post("training-library/:studentId/materials/:materialId/progress/:assetId") @Header("Cache-Control","no-store, private")
  async playback(@Req() request:AuthRequest,@Param("studentId") raw:string,@Param("materialId") material:string,
    @Param("assetId") asset:string,@Body() body:unknown){
    const {organizationId,studentId}=await this.trainingRoutineActor(request,raw);
    const {seconds}=readJson(z.strictObject({seconds:z.number().int().min(0).max(300)}),body);
    return this.trainingLibrary.savePlayback(organizationId,studentId,parse(uuid,material),parse(uuid,asset),seconds);
  }

  @Post("training-routines/:studentId/sessions") @Header("Cache-Control", "no-store, private")
  async trainingRoutineStart(@Req() request: AuthRequest, @Param("studentId") rawStudentId: string, @Body() raw: unknown) {
    const { organizationId, studentId } = await this.trainingRoutineActor(request, rawStudentId);
    const { routineId, disciplineId } = readJson(z.object({ routineId: uuid, disciplineId: uuid }), raw);
    return this.trainingRoutines.start(organizationId, studentId, routineId, disciplineId);
  }

  @Post("training-routines/:studentId/sessions/:sessionId/exercises/:exerciseId/complete") @Header("Cache-Control", "no-store, private")
  async trainingRoutineExerciseComplete(@Req() request: AuthRequest, @Param("studentId") rawStudentId: string,
    @Param("sessionId") rawSessionId: string, @Param("exerciseId") rawExerciseId: string) {
    const { organizationId, studentId, actor } = await this.trainingRoutineActor(request, rawStudentId);
    return this.trainingRoutines.completeExercise(organizationId, actor, studentId, parse(uuid, rawSessionId), parse(uuid, rawExerciseId));
  }

  @Post("training-routines/:studentId/sessions/:sessionId/finish") @Header("Cache-Control", "no-store, private")
  async trainingRoutineFinish(@Req() request: AuthRequest, @Param("studentId") rawStudentId: string, @Param("sessionId") rawSessionId: string) {
    const { organizationId, studentId } = await this.trainingRoutineActor(request, rawStudentId);
    return this.trainingRoutines.finish(organizationId, studentId, parse(uuid, rawSessionId));
  }

  @Get("notifications") @Header("Cache-Control", "no-store, private")
  async notifications(@Req() request: AuthRequest, @Query("unread") unread?: string, @Query("before") before?: string) {
    const secure = bridge(request); const { row } = await this.auth.session(cookie(request, portalCookie(secure, "session")));
    const dependents = await this.auth.dependents(row.userId);
    return this.announcements.inbox(await this.auth.organizationId(), row.userId, dependents.dependents, unread === "true", before ? parse(uuid, before) : undefined);
  }

  @Post("notifications/read/:notificationId") @Header("Cache-Control", "no-store, private")
  async notificationRead(@Req() request: AuthRequest, @Param("notificationId") rawId: string) {
    const secure = bridge(request, true); const { row, csrf: token } = await this.auth.session(cookie(request, portalCookie(secure, "session"))); csrf(request, token);
    const dependents = await this.auth.dependents(row.userId);
    return this.announcements.markRead(await this.auth.organizationId(), row.userId, parse(uuid, rawId), dependents.dependents);
  }

  @Post("notifications/read-all") @Header("Cache-Control", "no-store, private")
  async notificationsReadAll(@Req() request: AuthRequest) {
    const secure = bridge(request, true); const { row, csrf: token } = await this.auth.session(cookie(request, portalCookie(secure, "session"))); csrf(request, token);
    const dependents = await this.auth.dependents(row.userId);
    return this.announcements.markAllRead(await this.auth.organizationId(), row.userId, dependents.dependents);
  }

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
    const {enabled}=await this.store.settings(await this.auth.organizationId());
    return { user: { id: row.userId, name: row.name, email: row.email, username: row.username }, csrf: token,storeEnabled:enabled===true };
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

  @Post("auth/recovery/request") @Header("Cache-Control", "no-store, private") @HttpCode(202)
  async requestRecovery(@Req() request: AuthRequest, @Body() raw: unknown) {
    const secure = bridge(request, true);
    const submitted = requestHeader(request, "x-csrf-token");
    if (!verifyLoginChallenge(authSecret(), cookie(request, portalCookie(secure, "login")), submitted)) throw new ForbiddenException("Solicitação inválida.");
    return this.auth.requestRecovery(readJson(recoveryRequest, raw).identifier, requestHeader(request, "x-auth-address") ?? "unknown");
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

  @Get("dependents/:studentId/contract") @Header("Cache-Control", "no-store, private")
  async contract(@Req() request: AuthRequest, @Param("studentId") rawId: string) {
    const secure = bridge(request); const { row } = await this.auth.session(cookie(request, portalCookie(secure, "session")));
    return this.auth.contractOverview(row.userId, parse(uuid, rawId));
  }

  @Get("financial") @Header("Cache-Control", "no-store, private")
  async financial(@Req() request: AuthRequest) {
    const secure = bridge(request); const { row } = await this.auth.session(cookie(request, portalCookie(secure, "session")));
    return this.auth.financialOverview(row.userId);
  }

  @Post("dependents/:studentId/contract/requests") @Header("Cache-Control", "no-store, private")
  async requestContract(@Req() request: AuthRequest, @Param("studentId") rawId: string, @Body() body: unknown) {
    const secure = bridge(request, true); const { row, csrf: token } = await this.auth.session(cookie(request, portalCookie(secure, "session")));
    csrf(request, token);
    return this.auth.requestContractChange(row.userId, parse(uuid, rawId), readJson(portalContractRequest, body));
  }

  @Post("dependents/:studentId/contract/requests/:requestId/cancel") @Header("Cache-Control", "no-store, private")
  async cancelContract(@Req() request: AuthRequest, @Param("studentId") rawId: string, @Param("requestId") rawRequest: string) {
    const secure = bridge(request, true); const { row, csrf: token } = await this.auth.session(cookie(request, portalCookie(secure, "session")));
    csrf(request, token);
    return this.auth.cancelContractChange(row.userId, parse(uuid, rawId), parse(uuid, rawRequest));
  }

  @Get("dependents/:studentId/card")
  @Header("Cache-Control", "no-store, private")
  @Header("X-Robots-Tag", "noindex, nofollow")
  async studentCard(@Req() request: AuthRequest, @Param("studentId") rawId: string) {
    const secure = bridge(request);
    const { row } = await this.auth.session(cookie(request, portalCookie(secure, "session")));
    return this.auth.studentCard(row.userId, parse(uuid, rawId));
  }

  @Get("dependents/:studentId/academic") @Header("Cache-Control", "no-store, private")
  async academic(@Req() request: AuthRequest, @Param("studentId") rawId: string) {
    const secure = bridge(request); const { row } = await this.auth.session(cookie(request, portalCookie(secure, "session")));
    return this.auth.academic(row.userId, parse(uuid, rawId));
  }

  @Get("dependents/:studentId/check-in") @Header("Cache-Control","no-store, private")
  async choices(@Req() request:AuthRequest,@Param("studentId") raw:string){
    const secure=bridge(request),student=parse(uuid,raw);
    const {row}=await this.auth.session(cookie(request,portalCookie(secure,"session")));
    const org=await this.auth.checkInStudent(row.userId,student);
    return this.windows.options(org,student);
  }

  @Post("dependents/:studentId/check-in/confirm") @Header("Cache-Control","no-store, private")
  async checkIn(@Req() request:AuthRequest,@Param("studentId") raw:string,@Body() body:unknown){
    const secure=bridge(request,true),student=parse(uuid,raw);
    const {row,csrf:token}=await this.auth.session(cookie(request,portalCookie(secure,"session")));
    csrf(request,token);
    const org=await this.auth.checkInStudent(row.userId,student);
    return this.windows.checkIn(org,student,row.userId,parse(z.strictObject({sessionId:uuid}),body).sessionId);
  }

  @Get("dependents/:studentId/attendance") @Header("Cache-Control", "no-store, private")
  async attendance(@Req() request: AuthRequest, @Param("studentId") rawId: string) {
    const secure = bridge(request); const { row } = await this.auth.session(cookie(request, portalCookie(secure, "session")));
    return this.auth.attendanceHistory(row.userId, parse(uuid, rawId));
  }

  @Get("dependents/:studentId/schedule") @Header("Cache-Control", "no-store, private")
  async schedule(@Req() request: AuthRequest, @Param("studentId") rawId: string) {
    const secure = bridge(request); const { row } = await this.auth.session(cookie(request, portalCookie(secure, "session")));
    return this.auth.schedule(row.userId, parse(uuid, rawId));
  }

  @Get("dependents/:studentId/achievements") @Header("Cache-Control", "no-store, private")
  async achievements(@Req() request: AuthRequest, @Param("studentId") rawId: string) {
    const secure = bridge(request); const { row } = await this.auth.session(cookie(request, portalCookie(secure, "session")));
    return this.auth.achievementHistory(row.userId, parse(uuid, rawId));
  }

  @Get("dependents/:studentId/progression") @Header("Cache-Control", "no-store, private")
  async progression(@Req() request: AuthRequest, @Param("studentId") rawId: string) {
    const secure = bridge(request); const { row } = await this.auth.session(cookie(request, portalCookie(secure, "session")));
    return this.auth.progression(row.userId, parse(uuid, rawId));
  }
}
