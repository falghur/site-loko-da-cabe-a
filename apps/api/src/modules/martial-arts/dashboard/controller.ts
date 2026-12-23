import { z } from 'zod';
import {Controller,Get,Header,Inject,Param,Query,Req,UseFilters} from '@nestjs/common';import type {AuthRequest} from '../../../core/auth/auth-request.js';import {parse} from '../../automotive/inventory/contracts.js';import {SchoolAccess} from '../content/access.js';import {uuid} from '../content/contracts.js';import {SchoolErrors} from '../content/controller.js';import {SchoolDashboard} from './service.js';
const filters = z.strictObject({
  enrollmentStatus: z.enum(['active','suspended','ended','all']).default('active'),
  from: z.iso.date().optional(), to: z.iso.date().optional(),
}).refine(({ from, to }) => !from && !to || !!from && !!to && from >= '0001-01-01' &&
  from <= to && Date.parse(to) - Date.parse(from) <= 1096 * 86400000);

@Controller('admin/martial-arts/:organizationId/dashboard') @UseFilters(SchoolErrors) export class SchoolDashboardController{
 constructor(@Inject(SchoolAccess) private readonly access:SchoolAccess,@Inject(SchoolDashboard) private readonly dashboard:SchoolDashboard){}
 @Get("notifications") @Header("Cache-Control", "no-store, private")
  async notifications(@Req() req: AuthRequest, @Param("organizationId") raw: string) {
    const org = parse(uuid, raw);
    const permissions = await this.access.notificationPermissions(req, org);
    return this.dashboard.notifications(org, permissions);
  }

  @Get() @Header('Cache-Control','no-store, private') async operational(@Req() r:AuthRequest,@Param('organizationId') raw:string,@Query() query:unknown){const org=parse(uuid,raw);await this.access.authorize(r,org,'martial_arts.dashboard.read');const permissions=await this.access.notificationPermissions(r,org);
    return this.dashboard.operational(org,parse(filters,query),permissions);
  }
 @Get('finance') @Header('Cache-Control','no-store, private') async financial(@Req() r:AuthRequest,@Param('organizationId') raw:string){const org=parse(uuid,raw);await this.access.authorize(r,org,'martial_arts.reports.read');return this.dashboard.financial(org,(await this.access.notificationPermissions(r,org)).includes("martial_arts.store.sales.read"));}
}
