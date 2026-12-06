import { BadRequestException, Body, Controller, Get, Header, Inject, Param, ParseUUIDPipe, Post, Put, Query, Req, UseFilters } from "@nestjs/common";
import { z } from "zod";
import type { AuthRequest } from "../../../core/auth/auth-request.js";
import { SchoolAccess } from "../content/access.js";
import { PortalErrors } from "../portal/controller.js";
import { TrainingRoutines } from "./routines.service.js";

@Controller("admin/martial-arts/:organizationId/training-routines")
@UseFilters(PortalErrors)
export class AdminTrainingRoutinesController {
  constructor(@Inject(SchoolAccess) private readonly access: SchoolAccess,
    @Inject(TrainingRoutines) private readonly routines: TrainingRoutines) {}
  private async authorize(request: AuthRequest, org: string, mutation = false) {
    return this.access.authorize(request, org, "martial_arts.content.manage", mutation);
  }

  @Get() @Header("Cache-Control", "no-store, private")
  async list(@Req() request: AuthRequest, @Param("organizationId") org: string, @Query("state") state?: string) {
    await this.authorize(request, org); return this.routines.listAdmin(org, state);
  }
  @Get("options") @Header("Cache-Control", "no-store, private")
  async options(@Req() request: AuthRequest, @Param("organizationId") org: string) {
    await this.authorize(request, org); return this.routines.options(org);
  }
  @Post() @Header("Cache-Control", "no-store, private")
  async create(@Req() request: AuthRequest, @Param("organizationId") org: string, @Body() body: unknown) {
    const actor = await this.authorize(request, org, true); return this.routines.save(org, actor, null, body);
  }
  @Put(":id") @Header("Cache-Control", "no-store, private")
  async update(@Req() request: AuthRequest, @Param("organizationId") org: string, @Param("id", ParseUUIDPipe) id: string, @Body() body: unknown) {
    const actor = await this.authorize(request, org, true); return this.routines.save(org, actor, id, body);
  }
  @Post(":id/duplicate") @Header("Cache-Control", "no-store, private")
  async duplicate(@Req() request: AuthRequest, @Param("organizationId") org: string, @Param("id", ParseUUIDPipe) id: string) {
    const actor = await this.authorize(request, org, true); return this.routines.duplicate(org, actor, id);
  }
  @Post(":id/:action") @Header("Cache-Control", "no-store, private")
  async state(@Req() request: AuthRequest, @Param("organizationId") org: string, @Param("id", ParseUUIDPipe) id: string,
    @Param("action") action: string, @Body() raw: unknown) {
    const actor = await this.authorize(request, org, true);
    if (!["publish", "unpublish", "archive"].includes(action)) throw new BadRequestException("Ação inválida.");
    const { revision } = z.object({ revision: z.number().int().positive() }).parse(raw);
    return this.routines.changeState(org, actor, id, revision, action as "publish" | "unpublish" | "archive");
  }
  @Post("reorder") @Header("Cache-Control", "no-store, private")
  async reorder(@Req() request: AuthRequest, @Param("organizationId") org: string, @Body() raw: unknown) {
    const actor = await this.authorize(request, org, true);
    const { ids } = z.object({ ids: z.array(z.string().uuid()).min(1).max(500) }).parse(raw);
    return this.routines.reorder(org, actor, ids);
  }
  @Post("preview") @Header("Cache-Control", "no-store, private")
  async preview(@Req() request: AuthRequest, @Param("organizationId") org: string, @Body() body: unknown) {
    await this.authorize(request, org); return this.routines.preview(org, body);
  }
  @Get(":id/preview-students") @Header("Cache-Control", "no-store, private")
  async previewStudents(@Req() request: AuthRequest, @Param("organizationId") org: string, @Param("id", ParseUUIDPipe) id: string) {
    await this.authorize(request, org); return this.routines.previewStudents(org, id);
  }
}
