import { Body, Controller, ForbiddenException, Get, Header, HttpCode, Inject, Param, Post, Put, Req, UseFilters } from '@nestjs/common';
import { safeEqual } from '@platform/auth-security/security';
import { z } from 'zod';
import { requestHeader, type AuthRequest } from '../../../core/auth/auth-request.js';
import { parse } from '../../automotive/inventory/contracts.js';
import { SchoolAccess } from '../content/access.js';
import { uuid } from '../content/contracts.js';
import { SchoolErrors } from '../content/controller.js';
import { submissionInput, templateInput } from './contracts.js';
import { Assessments } from './service.js';

const settingsInput = z.strictObject({
  revision: z.number().int().min(1).max(2147483646), enabled: z.boolean(), policyApproved: z.boolean(),
});
const reviewInput = z.strictObject({
  precautions: z.string().trim().max(4000), needsInstructorReview: z.boolean(),
});
const publicKey = z.strictObject({ organizationId: uuid, token: z.string().regex(/^[A-Za-z0-9_-]{43}$/) });
const prefix = 'martial_arts.assessments.';

@Controller('admin/martial-arts/:org')
@UseFilters(SchoolErrors)
export class AdminAssessmentsController {
  constructor(@Inject(SchoolAccess) private readonly access: SchoolAccess, @Inject(Assessments) private readonly assessments: Assessments) {}

  @Get('assessment-template')
  @Header('Cache-Control', 'no-store, private')
  async template(@Req() request: AuthRequest, @Param('org') raw: string) {
    const org = parse(uuid, raw);
    try { await this.access.authorize(request, org, prefix + 'configure'); }
    catch (error) {
      if (!(error instanceof ForbiddenException)) throw error;
      await this.access.authorize(request, org, prefix + 'manage');
    }
    return { template: await this.assessments.template(org) };
  }

  @Put('assessment-template')
  @Header('Cache-Control', 'no-store, private')
  async saveTemplate(@Req() request: AuthRequest, @Param('org') raw: string, @Body() body: unknown) {
    const org = parse(uuid, raw);
    const actor = await this.access.authorize(request, org, prefix + 'configure', true);
    return this.assessments.saveTemplate(org, actor, parse(templateInput, body));
  }

  @Put('assessment-collection')
  @Header('Cache-Control', 'no-store, private')
  async collection(@Req() request: AuthRequest, @Param('org') raw: string, @Body() body: unknown) {
    const org = parse(uuid, raw);
    const actor = await this.access.authorize(request, org, prefix + 'configure', true);
    const { revision, enabled, policyApproved } = parse(settingsInput, body);
    return this.assessments.setPublic(org, actor, revision, enabled, policyApproved);
  }

  @Get('inquiries/:inquiry/assessments')
  @Header('Cache-Control', 'no-store, private')
  async list(@Req() request: AuthRequest, @Param('org') raw: string, @Param('inquiry') inquiry: string) {
    const org = parse(uuid, raw);
    try { await this.access.authorize(request, org, prefix + 'manage'); }
    catch (error) {
      if (!(error instanceof ForbiddenException)) throw error;
      await this.access.authorize(request, org, prefix + 'review');
    }
    return this.assessments.list(org, parse(uuid, inquiry));
  }

  @Post('inquiries/:inquiry/assessments')
  @Header('Cache-Control', 'no-store, private')
  async issue(@Req() request: AuthRequest, @Param('org') raw: string, @Param('inquiry') inquiry: string) {
    const org = parse(uuid, raw);
    const actor = await this.access.authorize(request, org, prefix + 'manage', true);
    return this.assessments.issue(org, parse(uuid, inquiry), actor);
  }

  @Post('inquiries/:inquiry/assessments/manual')
  @Header('Cache-Control', 'no-store, private')
  async record(@Req() request: AuthRequest, @Param('org') raw: string, @Param('inquiry') inquiry: string, @Body() body: unknown) {
    const org = parse(uuid, raw);
    const actor = await this.access.authorize(request, org, prefix + 'manage', true);
    return this.assessments.recordManually(org, parse(uuid, inquiry), actor, parse(submissionInput, body));
  }

  @Put('inquiries/:inquiry/assessments/:id/revoke')
  @Header('Cache-Control', 'no-store, private')
  async revoke(@Req() request: AuthRequest, @Param('org') raw: string, @Param('inquiry') inquiry: string, @Param('id') id: string) {
    const org = parse(uuid, raw);
    const actor = await this.access.authorize(request, org, prefix + 'manage', true);
    return this.assessments.revoke(org, parse(uuid, inquiry), parse(uuid, id), actor);
  }

  @Get('inquiries/:inquiry/assessments/:id')
  @Header('Cache-Control', 'no-store, private')
  async detail(@Req() request: AuthRequest, @Param('org') raw: string, @Param('inquiry') inquiry: string, @Param('id') id: string) {
    const org = parse(uuid, raw);
    const actor = await this.access.authorize(request, org, prefix + 'review');
    return this.assessments.reviewDetail(org, parse(uuid, inquiry), parse(uuid, id), actor);
  }

  @Put('inquiries/:inquiry/assessments/:id')
  @Header('Cache-Control', 'no-store, private')
  async review(@Req() request: AuthRequest, @Param('org') raw: string, @Param('inquiry') inquiry: string, @Param('id') id: string, @Body() body: unknown) {
    const org = parse(uuid, raw);
    const actor = await this.access.authorize(request, org, prefix + 'review', true);
    const input = parse(reviewInput, body);
    return this.assessments.review(org, parse(uuid, inquiry), parse(uuid, id), actor, input.precautions, input.needsInstructorReview);
  }

  @Get('students/:id/assessment-precautions')
  @Header('Cache-Control', 'no-store, private')
  async assigned(@Req() request: AuthRequest, @Param('org') raw: string, @Param('id') id: string) {
    const org = parse(uuid, raw);
    const actor = await this.access.authorize(request, org, prefix + 'assigned.read');
    return this.assessments.assignedPrecautions(org, parse(uuid, id), actor);
  }

  @Get('inquiries/:id/assessment-precautions')
  @Header('Cache-Control', 'no-store, private')
  async assignedTrial(@Req() request: AuthRequest, @Param('org') raw: string, @Param('id') id: string) {
    const org = parse(uuid, raw);
    const actor = await this.access.authorize(request, org, prefix + 'assigned.read');
    return this.assessments.inquiryPrecautions(org, parse(uuid, id), actor);
  }

  @Post('assessments/erase-expired')
  @Header('Cache-Control', 'no-store, private')
  async erase(@Req() request: AuthRequest, @Param('org') raw: string) {
    const org = parse(uuid, raw);
    const actor = await this.access.authorize(request, org, prefix + 'erase', true);
    return this.assessments.eraseExpired(org, actor);
  }
}

@Controller('public/martial-arts/assessment')
@UseFilters(SchoolErrors)
export class PublicAssessmentsController {
  constructor(@Inject(Assessments) private readonly assessments: Assessments) {}

  private authorizeBridge(request: AuthRequest) {
    const key = process.env.AUTH_BRIDGE_KEY;
    const received = requestHeader(request, 'x-auth-bridge');
    if (!key || !/^[A-Za-z0-9_-]{43}$/.test(key) || !received || !safeEqual(key, received) ||
        requestHeader(request, 'origin') !== (process.env.MARTIAL_ARTS_APP_ORIGIN ?? 'http://localhost:4322')) {
      throw new ForbiddenException('Solicitação não autorizada.');
    }
  }

  @Post('form')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async form(@Req() request: AuthRequest, @Body() body: unknown) {
    this.authorizeBridge(request);
    const { organizationId, token } = parse(publicKey, body);
    return this.assessments.publicTemplate(organizationId, token);
  }

  @Post('submit')
  @Header('Cache-Control', 'no-store')
  async submit(@Req() request: AuthRequest, @Body() body: unknown) {
    this.authorizeBridge(request);
    const { organizationId, token, ...answers } = parse(z.strictObject({ ...publicKey.shape, ...submissionInput.shape }), body);
    return this.assessments.submit(organizationId, token, answers);
  }
}
