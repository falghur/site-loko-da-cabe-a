import { Body, Controller, ForbiddenException, Get, Header, Inject, Param, Post, Query, Req, UseFilters } from "@nestjs/common";
import type { AuthRequest } from "../../../core/auth/auth-request.js";
import { parse } from "../../automotive/inventory/contracts.js";
import { SchoolAccess } from "../content/access.js";
import { uuid } from "../content/contracts.js";
import { SchoolErrors } from "../content/controller.js";
import { importConfirmRequest, importPreviewRequest, bulkExecuteRequest, bulkOperation, exportPreviewRequest, exportRequest } from "./imports.contracts.js";
import { StudentImports } from "./imports.service.js";
import { StudentBulkOperations } from "./bulk.service.js";
import { listing } from "./contracts.js";
import { importStudent } from "./imports.contracts.js";

@Controller("admin/martial-arts/:organizationId/students")
@UseFilters(SchoolErrors)
export class StudentOperationsController {
  constructor(
    @Inject(SchoolAccess) private readonly access: SchoolAccess,
    @Inject(StudentImports) private readonly imports: StudentImports,
    @Inject(StudentBulkOperations) private readonly bulk: StudentBulkOperations,
  ) {}

  @Get("import/options")
  @Header("Cache-Control", "no-store, private")
  async options(@Req() request: AuthRequest, @Param("organizationId") raw: string) {
    const org = parse(uuid, raw);
    await this.access.authorize(request, org, "martial_arts.students.read");
    const [modalities, classes, graduations, plans] = await Promise.all([
      this.hasRead(request, org, "martial_arts.disciplines.read"),
      this.hasRead(request, org, "martial_arts.classes.read"),
      this.hasRead(request, org, "martial_arts.graduation.read"),
      this.hasRead(request, org, "martial_arts.charges.read"),
    ]);
    return this.imports.options(org, { modalities, classes, graduations, plans });
  }

  @Post("import/preview")
  @Header("Cache-Control", "no-store, private")
  async preview(@Req() request: AuthRequest, @Param("organizationId") raw: string, @Body() body: unknown) {
    const org = parse(uuid, raw);
    const actor = await this.access.authorize(request, org, "martial_arts.students.manage", true);
    await this.access.authorize(request, org, "martial_arts.students.read");
    const input = parse(importPreviewRequest, body);
    await this.authorizeImportRows(request, org, input.rows.map((row) => row.record));
    this.imports.enforceRate(actor, org, "preview", 30);
    return this.imports.preview(org, actor, input.rows);
  }

  @Post("import/confirm")
  @Header("Cache-Control", "no-store, private")
  async confirm(@Req() request: AuthRequest, @Param("organizationId") raw: string, @Body() body: unknown) {
    const org = parse(uuid, raw);
    const actor = await this.access.authorize(request, org, "martial_arts.students.manage", true);
    await this.access.authorize(request, org, "martial_arts.students.read");
    const input = parse(importConfirmRequest, body);
    await this.authorizeImportRows(request, org, input.rows.filter((row) => row.action === "create").map((row) => row.record));
    this.imports.enforceRate(actor, org, "confirm", 120);
    return this.imports.confirm(org, actor, input);
  }

  @Get("import/history")
  @Header("Cache-Control", "no-store, private")
  async history(@Req() request: AuthRequest, @Param("organizationId") raw: string, @Query() query: unknown) {
    const org = parse(uuid, raw);
    const actor = await this.access.authorize(request, org, "martial_arts.students.read");
    const page = parse(listing, query).page;
    this.imports.enforceRate(actor, org, "history", 60);
    return this.imports.history(org, page);
  }

  @Post("bulk/preview")
  @Header("Cache-Control", "no-store, private")
  async bulkPreview(@Req() request: AuthRequest, @Param("organizationId") raw: string, @Body() body: unknown) {
    const org = parse(uuid, raw);
    await this.access.authorize(request, org, "martial_arts.students.manage", true);
    await this.access.authorize(request, org, "martial_arts.students.read");
    const input = parse(bulkOperation, body);
    await this.authorizeBulk(request, org, input.operation);
    return this.bulk.preview(org, input);
  }

  @Post("bulk/execute")
  @Header("Cache-Control", "no-store, private")
  async bulkExecute(@Req() request: AuthRequest, @Param("organizationId") raw: string, @Body() body: unknown) {
    const org = parse(uuid, raw);
    const actor = await this.access.authorize(request, org, "martial_arts.students.manage", true);
    await this.access.authorize(request, org, "martial_arts.students.read");
    const input = parse(bulkExecuteRequest, body);
    await this.authorizeBulk(request, org, input.operation);
    this.imports.enforceRate(actor, org, "confirm", 120);
    return this.bulk.execute(org, actor, input);
  }

  @Post("export")
  @Header("Cache-Control", "no-store, private")
  async export(@Req() request: AuthRequest, @Param("organizationId") raw: string, @Body() body: unknown) {
    const org = parse(uuid, raw);
    const actor = await this.access.authorize(request, org, "martial_arts.students.read", true);
    const input = parse(exportRequest, body);
    await this.authorizeExportFields(request, org, input.fields);
    this.imports.enforceRate(actor, org, "confirm", 120);
    return this.bulk.export(org, actor, input);
  }

  @Post("export/preview")
  @Header("Cache-Control", "no-store, private")
  async exportPreview(@Req() request: AuthRequest, @Param("organizationId") raw: string, @Body() body: unknown) {
    const org = parse(uuid, raw);
    const actor = await this.access.authorize(request, org, "martial_arts.students.read", true);
    const input = parse(exportPreviewRequest, body);
    await this.authorizeExportFields(request, org, input.fields);
    this.imports.enforceRate(actor, org, "preview", 30);
    return this.bulk.previewExport(org, input);
  }

  private async authorizeImportRows(request: AuthRequest, org: string, rawRows: unknown[]) {
    for (const raw of rawRows) {
      const parsed = importStudent.safeParse(raw);
      if (!parsed.success) continue;
      const record = parsed.data;
      if (record.guardian) await this.access.authorize(request, org, "martial_arts.guardians.manage", true);
      if (record.modalities.length) await this.access.authorize(request, org, "martial_arts.enrollments.manage", true);
      if (record.modalities.some((item) => item.classId)) await this.access.authorize(request, org, "martial_arts.classes.manage", true);
      if (record.modalities.some((item) => item.levelId)) await this.access.authorize(request, org, "martial_arts.graduation.manage", true);
      if (record.modalities.some((item) => item.planId)) await this.access.authorize(request, org, "martial_arts.charges.manage", true);
      if (record.membershipAgreement) {
        await this.access.authorize(request, org, "martial_arts.enrollments.manage", true);
        await this.access.authorize(request, org, "martial_arts.classes.manage", true);
        await this.access.authorize(request, org, "martial_arts.charges.manage", true);
      }
    }
  }

  private async authorizeBulk(request: AuthRequest, org: string, operation: "modality" | "class" | "plan") {
    if (operation === "modality") await this.access.authorize(request, org, "martial_arts.enrollments.manage", true);
    if (operation === "class") {
      await this.access.authorize(request, org, "martial_arts.enrollments.manage", true);
      await this.access.authorize(request, org, "martial_arts.classes.manage", true);
    }
    if (operation === "plan") await this.access.authorize(request, org, "martial_arts.charges.manage", true);
  }

  private async authorizeExportFields(request: AuthRequest, org: string, fields: string[]) {
    if (fields.includes("modalities")) {
      await this.access.authorize(request, org, "martial_arts.enrollments.read");
      await this.access.authorize(request, org, "martial_arts.disciplines.read");
    }
    if (fields.includes("classes")) await this.access.authorize(request, org, "martial_arts.classes.read");
    if (fields.includes("graduations")) await this.access.authorize(request, org, "martial_arts.graduation.read");
  }

  private async hasRead(request: AuthRequest, org: string, permission: string) {
    try {
      await this.access.authorize(request, org, permission);
      return true;
    } catch (error) {
      if (error instanceof ForbiddenException) return false;
      throw error;
    }
  }
}
