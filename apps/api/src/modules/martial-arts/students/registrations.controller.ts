import { Body, Controller, ForbiddenException, Get, Header, HttpCode, Inject, Param, Post, Put, Query, Req, UseFilters } from "@nestjs/common";
import { safeEqual } from "@platform/auth-security/security";
import type { AuthRequest } from "../../../core/auth/auth-request.js";
import { requestHeader } from "../../../core/auth/auth-request.js";
import { parse } from "../../automotive/inventory/contracts.js";
import { SchoolAccess } from "../content/access.js";
import { SchoolErrors } from "../content/controller.js";
import { uuid } from "../content/contracts.js";
import {
  approveRegistrationRequest,
  anonymizeRegistrationRequests,
  batchApproveRegistrationRequests,
  createRegistrationCampaign,
  publicRegistrationSubmission,
  registrationRequestList,
  registrationToken,
  rejectRegistrationRequest,
  updateRegistrationRequest,
} from "./registrations.contracts.js";
import { StudentRegistrations } from "./registrations.service.js";

@Controller("admin/martial-arts/:organizationId/students")
@UseFilters(SchoolErrors)
export class StudentRegistrationsController {
  constructor(
    @Inject(SchoolAccess) private readonly access: SchoolAccess,
    @Inject(StudentRegistrations) private readonly registrations: StudentRegistrations,
  ) {}

  @Get("registrations/campaigns") @Header("Cache-Control", "no-store, private")
  async campaigns(@Req() req: AuthRequest, @Param("organizationId") raw: string) {
    const org = parse(uuid, raw);
    await this.access.authorize(req, org, "martial_arts.students.read");
    return this.registrations.campaigns(org);
  }

  @Post("registrations/campaigns") @Header("Cache-Control", "no-store, private")
  async createCampaign(@Req() req: AuthRequest, @Param("organizationId") raw: string, @Body() body: unknown) {
    const org = parse(uuid, raw);
    const actor = await this.access.authorize(req, org, "martial_arts.students.manage", true);
    return this.registrations.createCampaign(org, actor, parse(createRegistrationCampaign, body));
  }

  @Post("registrations/campaigns/:id/link") @Header("Cache-Control", "no-store, private")
  async rotateLink(@Req() req: AuthRequest, @Param("organizationId") raw: string, @Param("id") rawId: string) {
    const org = parse(uuid, raw);
    const actor = await this.access.authorize(req, org, "martial_arts.students.manage", true);
    return this.registrations.rotateLink(org, actor, parse(uuid, rawId));
  }

  @Post("registrations/campaigns/:id/close") @Header("Cache-Control", "no-store, private")
  async closeCampaign(@Req() req: AuthRequest, @Param("organizationId") raw: string, @Param("id") rawId: string) {
    const org = parse(uuid, raw);
    const actor = await this.access.authorize(req, org, "martial_arts.students.manage", true);
    return this.registrations.changeCampaignState(org, actor, parse(uuid, rawId), "close");
  }

  @Post("registrations/campaigns/:id/revoke") @Header("Cache-Control", "no-store, private")
  async revokeCampaign(@Req() req: AuthRequest, @Param("organizationId") raw: string, @Param("id") rawId: string) {
    const org = parse(uuid, raw);
    const actor = await this.access.authorize(req, org, "martial_arts.students.manage", true);
    return this.registrations.changeCampaignState(org, actor, parse(uuid, rawId), "revoke");
  }

  @Get("registrations/requests") @Header("Cache-Control", "no-store, private")
  async requests(@Req() req: AuthRequest, @Param("organizationId") raw: string, @Query() query: unknown) {
    const org = parse(uuid, raw);
    await this.access.authorize(req, org, "martial_arts.students.read");
    return this.registrations.requests(org, parse(registrationRequestList, query));
  }

  @Get("registrations/requests/:id") @Header("Cache-Control", "no-store, private")
  async requestDetail(@Req() req: AuthRequest, @Param("organizationId") raw: string, @Param("id") rawId: string) {
    const org = parse(uuid, raw);
    await this.access.authorize(req, org, "martial_arts.students.read");
    const result = await this.registrations.requestDetail(org, parse(uuid, rawId));
    if ("requestedAgreement" in result && result.requestedAgreement) await this.access.authorize(req, org, "martial_arts.charges.read");
    return result;
  }

  @Put("registrations/requests/:id") @Header("Cache-Control", "no-store, private")
  async updateRequest(@Req() req: AuthRequest, @Param("organizationId") raw: string, @Param("id") rawId: string, @Body() body: unknown) {
    const org = parse(uuid, raw);
    const actor = await this.access.authorize(req, org, "martial_arts.students.manage", true);
    return this.registrations.updateRequest(org, parse(uuid, rawId), actor, parse(updateRegistrationRequest, body));
  }

  @Post("registrations/requests/approve-batch") @Header("Cache-Control", "no-store, private")
  async approveBatch(@Req() req: AuthRequest, @Param("organizationId") raw: string, @Body() body: unknown) {
    const org = parse(uuid, raw);
    const actor = await this.access.authorize(req, org, "martial_arts.students.manage", true);
    return this.registrations.approveBatch(org, actor, parse(batchApproveRegistrationRequests, body));
  }

  @Post("registrations/retention/anonymize") @Header("Cache-Control", "no-store, private")
  async anonymizeExpiredAndRejected(@Req() req: AuthRequest, @Param("organizationId") raw: string, @Body() body: unknown) {
    const org = parse(uuid, raw);
    const actor = await this.access.authorize(req, org, "martial_arts.students.manage", true);
    return this.registrations.anonymizeExpiredAndRejected(org, actor, parse(anonymizeRegistrationRequests, body));
  }

  @Post("registrations/requests/:id/approve") @Header("Cache-Control", "no-store, private")
  async approve(@Req() req: AuthRequest, @Param("organizationId") raw: string, @Param("id") rawId: string, @Body() body: unknown) {
    const org = parse(uuid, raw);
    const actor = await this.access.authorize(req, org, "martial_arts.students.manage", true);
    const input = parse(approveRegistrationRequest, body);
    if (input.agreement) {
      await this.access.authorize(req, org, "martial_arts.enrollments.manage", true);
      await this.access.authorize(req, org, "martial_arts.charges.manage", true);
    }
    return this.registrations.approve(org, parse(uuid, rawId), actor, input);
  }

  @Post("registrations/requests/:id/reject") @Header("Cache-Control", "no-store, private")
  async reject(@Req() req: AuthRequest, @Param("organizationId") raw: string, @Param("id") rawId: string, @Body() body: unknown) {
    const org = parse(uuid, raw);
    const actor = await this.access.authorize(req, org, "martial_arts.students.manage", true);
    const input = parse(rejectRegistrationRequest, body);
    return this.registrations.reject(org, parse(uuid, rawId), actor, input.revision);
  }
}

@Controller("public/martial-arts/registrations")
@UseFilters(SchoolErrors)
export class PublicStudentRegistrationsController {
  constructor(@Inject(StudentRegistrations) private readonly registrations: StudentRegistrations) {}

  @Post("campaign") @HttpCode(200) @Header("Cache-Control", "no-store")
  async campaign(@Req() req: AuthRequest, @Body() body: unknown) {
    this.assertPublicBridge(req);
    return this.registrations.publicCampaign(parse(registrationToken, body).token);
  }

  @Post("submit") @HttpCode(202) @Header("Cache-Control", "no-store")
  async submit(@Req() req: AuthRequest, @Body() body: unknown) {
    this.assertPublicBridge(req);
    return this.registrations.submitPublic(parse(publicRegistrationSubmission, body));
  }

  private assertPublicBridge(request: AuthRequest) {
    const secret = process.env.AUTH_BRIDGE_KEY;
    const origin = process.env.MARTIAL_ARTS_APP_ORIGIN ?? "http://localhost:4322";
    const received = requestHeader(request, "x-auth-bridge");
    if (!secret || !/^[A-Za-z0-9_-]{43}$/.test(secret) || !received || !safeEqual(secret, received) || requestHeader(request, "origin") !== origin) {
      throw new ForbiddenException("Solicitação não autorizada.");
    }
  }
}
