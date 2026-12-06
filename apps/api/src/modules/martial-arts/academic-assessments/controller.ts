import { Body, Controller, Get, Header, Inject, Param, Post, Put, Query, Req, UseFilters } from "@nestjs/common";
import type { AuthRequest } from "../../../core/auth/auth-request.js";
import { parse } from "../../automotive/inventory/contracts.js";
import { SchoolAccess } from "../content/access.js";
import { uuid } from "../content/contracts.js";
import { SchoolErrors } from "../content/controller.js";
import { createAssessmentInput, editAssessmentInput, templateInput, visibilityInput } from "./contracts.js";
import { AcademicAssessments } from "./service.js";

@Controller("admin/martial-arts/:org/academic-assessments")
@UseFilters(SchoolErrors)
export class AcademicAssessmentsController {
  constructor(
    @Inject(SchoolAccess) private readonly access: SchoolAccess,
    @Inject(AcademicAssessments) private readonly assessments: AcademicAssessments,
  ) {}

  @Get("options")
  @Header("Cache-Control", "no-store, private")
  async options(@Req() request: AuthRequest, @Param("org") raw: string) {
    const org = parse(uuid, raw);
    await this.access.authorize(request, org, "martial_arts.graduation.manage");
    return this.assessments.options(org);
  }

  @Get("templates")
  @Header("Cache-Control", "no-store, private")
  async templates(@Req() request: AuthRequest, @Param("org") raw: string, @Query("discipline") discipline: string) {
    const org = parse(uuid, raw);
    await this.access.authorize(request, org, "martial_arts.graduation.manage");
    return this.assessments.templates(org, parse(uuid, discipline));
  }

  @Post("templates")
  async createTemplate(@Req() request: AuthRequest, @Param("org") raw: string, @Body() body: unknown) {
    const org = parse(uuid, raw);
    await this.access.authorize(request, org, "martial_arts.graduation.manage", true);
    return this.assessments.saveTemplate(org, null, parse(templateInput, body));
  }

  @Put("templates/:id")
  async editTemplate(@Req() request: AuthRequest, @Param("org") raw: string, @Param("id") id: string, @Body() body: unknown) {
    const org = parse(uuid, raw);
    await this.access.authorize(request, org, "martial_arts.graduation.manage", true);
    return this.assessments.saveTemplate(org, parse(uuid, id), parse(templateInput, body));
  }

  @Get("students/:id")
  @Header("Cache-Control", "no-store, private")
  async history(@Req() request: AuthRequest, @Param("org") raw: string, @Param("id") id: string) {
    const org = parse(uuid, raw);
    await this.access.authorize(request, org, "martial_arts.graduation.manage");
    return this.assessments.adminHistory(org, parse(uuid, id));
  }

  @Post()
  async create(@Req() request: AuthRequest, @Param("org") raw: string, @Body() body: unknown) {
    const org = parse(uuid, raw);
    const actor = await this.access.authorize(request, org, "martial_arts.graduation.manage", true);
    return this.assessments.create(org, actor, parse(createAssessmentInput, body));
  }

  @Put(":id")
  async edit(@Req() request: AuthRequest, @Param("org") raw: string, @Param("id") id: string, @Body() body: unknown) {
    const org = parse(uuid, raw);
    const actor = await this.access.authorize(request, org, "martial_arts.graduation.manage", true);
    return this.assessments.change(org, parse(uuid, id), actor, parse(editAssessmentInput, body));
  }

  @Put(":id/visibility")
  async visibility(@Req() request: AuthRequest, @Param("org") raw: string, @Param("id") id: string, @Body() body: unknown) {
    const org = parse(uuid, raw);
    const actor = await this.access.authorize(request, org, "martial_arts.graduation.manage", true);
    return this.assessments.change(org, parse(uuid, id), actor, parse(visibilityInput, body));
  }
}
