import { feedbackInput } from "./community.js";
import { trainingScope } from "./scope.js";
import { BadRequestException, Body, Controller, Get, Header, Inject, Param, ParseUUIDPipe, Post, Put, Query, Req, Res, UseFilters } from "@nestjs/common";
import type { Multipart } from "@fastify/multipart";
import type { Readable } from "node:stream";
import type { AuthRequest } from "../../../core/auth/auth-request.js";
import { cookie, csrf } from "../../../core/auth/auth-request.js";
import { SchoolAccess } from "../content/access.js";
import { PortalAuth } from "../portal/auth.service.js";
import { PortalErrors } from "../portal/controller.js";
import { TrainingLibrary, trainingTargetsInput } from "./service.js";
import { z } from "zod";

type UploadRequest = AuthRequest & { isMultipart(): boolean; parts(options: { limits: { files: number; fields: number; parts: number; fileSize: number } }): AsyncIterable<Multipart> };
type Reply = { header(name: string, value: string | string[]): void; code(status: number): Reply; send(body?: unknown): void };
const string = (value: unknown, max = 160) => typeof value === "string" ? value.trim().slice(0, max) : "";

@Controller("admin/martial-arts/:organizationId/training-library")
@UseFilters(PortalErrors)
export class AdminTrainingLibraryController {
  private activeUploads = 0;
  constructor(@Inject(SchoolAccess) private readonly access: SchoolAccess, @Inject(TrainingLibrary) private readonly library: TrainingLibrary) {}

  private async authorize(request: AuthRequest, rawOrg: string, mutation = false) {
    return { org: rawOrg, actor: await this.access.authorize(request, rawOrg, "martial_arts.content.manage", mutation) };
  }

  private async scoped(req:AuthRequest,org:string,mutation=false,id?:string){
    const scope=await trainingScope(this.access,req,org,mutation);
    if(id&&!scope.global)scope.check((await this.library.previewMaterial(org,id)).targets);
    return scope;
  }
  @Get() @Header("Cache-Control", "no-store, private")
  async list(@Req() req: AuthRequest, @Param("organizationId") org: string, @Query("state") state?: string, @Query("categoryId") categoryId?: string) {
    const scope=await this.scoped(req,org);
    const data=await this.library.listAdmin(org,{state,categoryId});
    return {...data,items:data.items.filter(item=>scope.permits(item.targets))};
  }
  @Get("search") @Header("Cache-Control","no-store, private")
  async search(@Req() req:AuthRequest,@Param("organizationId",ParseUUIDPipe) org:string,@Query("term") raw:string){
    const scope=await this.scoped(req,org);
    const term=z.string().trim().min(2).max(80).safeParse(raw);
    if(!term.success)throw new BadRequestException();
    const matches=await this.library.matchTitles(org,term.data);
    return {items:matches.filter(row=>scope.permits(row.targets)).slice(0,8).map(({id,title})=>({id,title}))};
  }

  @Get("materials/:id/discussion") @Header("Cache-Control","no-store, private")
  async discussion(@Req() req:AuthRequest,@Param("organizationId",ParseUUIDPipe) org:string,@Param("id",ParseUUIDPipe) id:string,@Query("events") events?:string){
    const scope=await this.scoped(req,org,false,id);
    const info=await this.library.community(org,id);
    if(!scope.global)return {...info,history:[]};
    if(events==="1"){
      await this.access.authorize(req,org,"martial_arts.events.read");
      return {...info,eventId:await this.library.linkedEvent(org,id)};
    }
    return info;
  }
  @Post("materials/:id/discussion") @Header("Cache-Control","no-store, private")
  async moderate(@Req() req:AuthRequest,@Param("organizationId",ParseUUIDPipe) org:string,@Param("id",ParseUUIDPipe) id:string,@Body() body:unknown){
    const scope=await this.scoped(req,org,true,id);
    const input=feedbackInput.safeParse(body);
    if(!input.success)throw new BadRequestException();
    if(input.data.action==="placement"&&input.data.eventId!==undefined)await this.access.authorize(req,org,"martial_arts.events.manage",true);
    if(input.data.action==="placement"||input.data.action==="preferences")await this.authorize(req,org,true);
    const result=await this.library.moderate(org,id,scope.actor,input.data);
    return scope.global?result:{...result,history:[]};
  }
  @Get("options") @Header("Cache-Control", "no-store, private")
  async options(@Req() req: AuthRequest, @Param("organizationId") org: string) { const scope=await this.scoped(req,org);
    const data=scope.restrict(await this.library.options(org));
    return {...data,instructors:data.instructors.filter(i=>scope.global||scope.assigned.some(a=>a.instructorId===i.id))}; }
  @Post("categories") @Header("Cache-Control", "no-store, private")
  async category(@Req() req: AuthRequest, @Param("organizationId") org: string, @Body() body: unknown) {
    const { actor } = await this.scoped(req, org, true);
    const name = body && typeof body === "object" && "name" in body ? (body as { name: unknown }).name : undefined;
    return this.library.createCategory(org, actor, name);
  }
  @Put("settings") @Header("Cache-Control", "no-store, private")
  async settings(@Req() req: AuthRequest, @Param("organizationId") org: string, @Body() body: unknown) {
    const { actor } = await this.authorize(req, org, true);
    await this.access.authorize(req, org, "martial_arts.charges.manage", true);
    return this.library.saveSettings(org, actor, body);
  }
  @Get("students/:studentId/tuition-preview") @Header("Cache-Control", "no-store, private")
  async tuitionPreview(@Req() req: AuthRequest, @Param("organizationId") org: string, @Param("studentId", ParseUUIDPipe) student: string) {
    await this.authorize(req, org); await this.access.authorize(req, org, "martial_arts.charges.read");
    return this.library.tuitionPreview(org, student);
  }
  @Get("students") @Header("Cache-Control", "no-store, private")
  async tuitionStudents(@Req() req: AuthRequest, @Param("organizationId") org: string) {
    await this.authorize(req, org); await this.access.authorize(req, org, "martial_arts.charges.read");
    return this.library.tuitionStudents(org);
  }
  @Get("students/:studentId/exemptions") @Header("Cache-Control", "no-store, private")
  async exemptions(@Req() req: AuthRequest, @Param("organizationId") org: string, @Param("studentId", ParseUUIDPipe) student: string) {
    await this.authorize(req, org); await this.access.authorize(req, org, "martial_arts.charges.read");
    return this.library.exemptions(org, student);
  }
  @Post("students/:studentId/exemptions") @Header("Cache-Control", "no-store, private")
  async grantExemption(@Req() req: AuthRequest, @Param("organizationId") org: string, @Param("studentId", ParseUUIDPipe) student: string, @Body() body: unknown) {
    const { actor } = await this.authorize(req, org, true); await this.access.authorize(req, org, "martial_arts.charges.manage", true);
    return this.library.grantExemption(org, actor, student, body);
  }
  @Post("exemptions/:id/revoke") @Header("Cache-Control", "no-store, private")
  async revokeExemption(@Req() req: AuthRequest, @Param("organizationId") org: string, @Param("id", ParseUUIDPipe) id: string, @Body() raw: unknown) {
    const { actor } = await this.authorize(req, org, true); await this.access.authorize(req, org, "martial_arts.charges.manage", true);
    const reason = raw && typeof raw === "object" && "reason" in raw ? (raw as { reason: unknown }).reason : undefined;
    return this.library.revokeExemption(org, actor, id, reason);
  }
  @Post("materials") @Header("Cache-Control", "no-store, private")
  async create(@Req() req: AuthRequest, @Param("organizationId") org: string, @Body() body: unknown) {
    const scope=await this.scoped(req,org,true); scope.validate(body); return this.library.saveMaterial(org,scope.actor,null,body);
  }
  @Put("materials/:id") @Header("Cache-Control", "no-store, private")
  async update(@Req() req: AuthRequest, @Param("organizationId") org: string, @Param("id", ParseUUIDPipe) id: string, @Body() body: unknown) {
    const scope=await this.scoped(req,org,true,id); scope.validate(body); return this.library.saveMaterial(org,scope.actor,id,body);
  }
  @Post("materials/:id/:action") @Header("Cache-Control", "no-store, private")
  async state(@Req() req: AuthRequest, @Param("organizationId") org: string, @Param("id", ParseUUIDPipe) id: string,
    @Param("action") action: "publish" | "unpublish" | "archive", @Body() body: unknown) {
    const { actor } = await this.scoped(req, org, true,id);
    if (!["publish", "unpublish", "archive"].includes(action)) throw new BadRequestException("Ação inválida.");
    const revision = body && typeof body === "object" && "revision" in body ? Number((body as { revision: unknown }).revision) : NaN;
    if (!Number.isSafeInteger(revision) || revision < 1) throw new BadRequestException("Revisão inválida.");
    return this.library.changeState(org, actor, id, revision, action,z.object({notify:z.boolean().optional()}).parse(body).notify);
  }
  @Post("reorder") @Header("Cache-Control", "no-store, private")
  async reorder(@Req() req: AuthRequest, @Param("organizationId") org: string, @Body() body: unknown) {
    const scope=await this.scoped(req,org,true);
    const ids = body && typeof body === "object" && "ids" in body ? (body as { ids: unknown }).ids : null;
    if (!Array.isArray(ids) || ids.some((item) => typeof item !== "string")) throw new BadRequestException("Lista de ordem inválida.");
    if(!scope.global)for(const id of z.array(z.string().uuid()).max(500).parse(ids))scope.check((await this.library.previewMaterial(org,id)).targets);
    return this.library.reorder(org, scope.actor, ids);
  }
  @Post("preview-audience") @Header("Cache-Control", "no-store, private")
  async preview(@Req() req: AuthRequest, @Param("organizationId") org: string, @Body() raw: unknown) {
    const scope=await this.scoped(req,org); scope.validate(raw);
    const body = z.object({ audience: z.enum(["all", "adult", "child"]), targets: trainingTargetsInput }).parse(raw);
    return this.library.previewAudience(org, body.audience, body.targets);
  }
  @Get("materials/:id/preview") @Header("Cache-Control", "no-store, private")
  async material(@Req() req: AuthRequest, @Param("organizationId") org: string, @Param("id", ParseUUIDPipe) id: string) {
    await this.scoped(req,org,false,id); return this.library.previewMaterial(org, id);
  }
  @Get("materials/:id/preview-students") @Header("Cache-Control", "no-store, private")
  async students(@Req() req: AuthRequest, @Param("organizationId") org: string, @Param("id", ParseUUIDPipe) id: string) {
    await this.scoped(req,org,false,id); return this.library.previewStudents(org, id);
  }
  @Post("materials/:id/assets/:type") @Header("Cache-Control", "no-store, private")
  async upload(@Req() req: UploadRequest, @Param("organizationId") org: string, @Param("id", ParseUUIDPipe) id: string,
    @Param("type") type: string, @Query("name") displayName?: string) {
    const { actor } = await this.scoped(req, org, true,id);
    if (!["image", "pdf", "video"].includes(type)) throw new BadRequestException("Tipo de arquivo inválido.");
    if (!req.isMultipart()) throw new BadRequestException("Envie um arquivo multipart.");
    if (this.activeUploads >= 2) throw new BadRequestException("Há envios em andamento. Tente novamente.");
    this.activeUploads++;
    try {
      const max = type === "image" ? 12 * 1024 * 1024 : type === "pdf" ? 20 * 1024 * 1024 : 250 * 1024 * 1024;
      for await (const part of req.parts({ limits: { files: 1, fields: 0, parts: 1, fileSize: max + 1 } })) {
        if (part.type !== "file" || part.fieldname !== "file") throw new BadRequestException("Envie um único arquivo no campo file.");
        const label = string(displayName) || string(part.filename) || "Arquivo";
        if (type === "video") return this.library.uploadVideo(org, actor, id, label, part.filename, part.file as Readable);
        const buffer = await part.toBuffer();
        if (type === "image") return this.library.uploadImage(org, actor, id, label, part.filename, buffer);
        return this.library.uploadPdf(org, actor, id, label, part.filename, buffer);
      }
      throw new BadRequestException("Selecione um arquivo.");
    } finally { this.activeUploads--; }
  }
  @Post("materials/:id/assets/:assetId/remove") @Header("Cache-Control", "no-store, private")
  async remove(@Req() req: AuthRequest, @Param("organizationId") org: string, @Param("id", ParseUUIDPipe) material: string,
    @Param("assetId", ParseUUIDPipe) asset: string, @Body() raw: unknown) {
    const { actor } = await this.scoped(req, org, true,material);
    const revision = raw && typeof raw === "object" && "revision" in raw ? Number((raw as { revision: unknown }).revision) : NaN;
    return this.library.removeAsset(org, actor, material, asset, revision);
  }
  @Post("materials/:id/assets/:assetId/retry-scan") @Header("Cache-Control", "no-store, private")
  async retryPdfScan(@Req() req: AuthRequest, @Param("organizationId") org: string, @Param("id", ParseUUIDPipe) material: string,
    @Param("assetId", ParseUUIDPipe) asset: string) {
    await this.scoped(req,org,true,material);
    return this.library.retryPdfScan(org, material, asset);
  }
  @Get("materials/:id/assets/:assetId/:kind") @Header("Cache-Control", "no-store, private")
  async adminAsset(@Req() req: AuthRequest, @Param("organizationId") org: string, @Param("id", ParseUUIDPipe) material: string,
    @Param("assetId", ParseUUIDPipe) asset: string, @Param("kind") kind: string, @Req() request: AuthRequest, @Res() reply: Reply) {
    await this.scoped(request,org,false,material);
    return this.send(reply, await this.library.adminAsset(org, material, asset, kind === "thumbnail", request.headers.range));
  }
  private send(reply: Reply, data: unknown) {
    reply.header("X-Content-Type-Options", "nosniff"); reply.header("Content-Security-Policy", "default-src 'none'; sandbox");
    if (!data || typeof data !== "object") return reply.send(data);
    const record = data as Record<string, unknown>;
    if (record.headers && typeof record.headers === "object" && typeof record.status === "number") {
      for (const [key, value] of Object.entries(record.headers)) reply.header(key, String(value));
      return reply.code(record.status).send(record.stream);
    }
    if (typeof record.getStream === "function") return data;
    reply.header("Content-Type", typeof record.type === "string" ? record.type : "application/octet-stream");
    return reply.send(record.stream);
  }
}

