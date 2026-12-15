import {Controller,Get,Header,Inject,Param,Req,UseFilters} from '@nestjs/common';import type {AuthRequest} from '../../../core/auth/auth-request.js';import {parse} from '../../automotive/inventory/contracts.js';import {SchoolAccess} from '../content/access.js';import {uuid} from '../content/contracts.js';import {SchoolErrors} from '../content/controller.js';import {SchoolDashboard} from './service.js';
@Controller('admin/martial-arts/:organizationId/dashboard') @UseFilters(SchoolErrors) export class SchoolDashboardController{
 constructor(@Inject(SchoolAccess) private readonly access:SchoolAccess,@Inject(SchoolDashboard) private readonly dashboard:SchoolDashboard){}
 @Get("notifications") @Header("Cache-Control", "no-store, private")
  async notifications(@Req() req: AuthRequest, @Param("organizationId") raw: string) {
    const org = parse(uuid, raw);
    const permissions = await this.access.notificationPermissions(req, org);
    return this.dashboard.notifications(org, permissions);
  }

  @Get() @Header('Cache-Control','no-store, private') async operational(@Req() r:AuthRequest,@Param('organizationId') raw:string){const org=parse(uuid,raw);await this.access.authorize(r,org,'martial_arts.dashboard.read');return this.dashboard.operational(org);}
 @Get('finance') @Header('Cache-Control','no-store, private') async financial(@Req() r:AuthRequest,@Param('organizationId') raw:string){const org=parse(uuid,raw);await this.access.authorize(r,org,'martial_arts.reports.read');return this.dashboard.financial(org);}
}
