import { Body, Controller, Get, Header, Inject, Param, Post, Put, Req, UseFilters } from '@nestjs/common';
import type { AuthRequest } from '../../../core/auth/auth-request.js';
import { parse } from '../../automotive/inventory/contracts.js';
import { SchoolAccess } from '../content/access.js';
import { uuid } from '../content/contracts.js';
import { SchoolErrors } from '../content/controller.js';
import { challengeInput, achievementInput, awardCorrectionInput, recognitionInput } from './contracts.js';
import { Achievements } from './service.js';

@Controller('admin/martial-arts/:org/achievements')
@UseFilters(SchoolErrors)
export class AchievementsController {
  constructor(@Inject(SchoolAccess) private readonly access: SchoolAccess,
    @Inject(Achievements) private readonly achievements: Achievements) {}


  @Get("challenges") @Header("Cache-Control","no-store, private")
  async challenges(@Req() req:AuthRequest,@Param("org") raw:string){
    const org=parse(uuid,raw);
    await this.access.authorize(req,org,"martial_arts.graduation.manage");
    return this.achievements.collective(org);
  }
  @Post("challenges")
  async challenge(@Req() req:AuthRequest,@Param("org") raw:string,@Body() body:unknown){
    const org=parse(uuid,raw);
    const actor=await this.access.authorize(req,org,"martial_arts.graduation.manage",true);
    return this.achievements.challenge(org,actor,parse(challengeInput,body));
  }
  @Get('definitions') @Header('Cache-Control', 'no-store, private')
  async definitions(@Req() request: AuthRequest, @Param('org') raw: string) {
    const org = parse(uuid, raw);
    await this.access.authorize(request, org, 'martial_arts.graduation.manage');
    return this.achievements.definitions(org);
  }

  @Post('definitions')
  async create(@Req() request: AuthRequest, @Param('org') raw: string, @Body() body: unknown) {
    const org = parse(uuid, raw);
    await this.access.authorize(request, org, 'martial_arts.graduation.manage', true);
    return this.achievements.saveDefinition(org, null, parse(achievementInput, body));
  }

  @Put('definitions/:id')
  async update(@Req() request: AuthRequest, @Param('org') raw: string, @Param('id') id: string, @Body() body: unknown) {
    const org = parse(uuid, raw);
    await this.access.authorize(request, org, 'martial_arts.graduation.manage', true);
    return this.achievements.saveDefinition(org, parse(uuid, id), parse(achievementInput, body));
  }

  @Get('students/:studentId') @Header('Cache-Control', 'no-store, private')
  async awards(@Req() request: AuthRequest, @Param('org') raw: string, @Param('studentId') student: string) {
    const org = parse(uuid, raw);
    await this.access.authorize(request, org, 'martial_arts.graduation.manage');
    return this.achievements.adminAwards(org, parse(uuid, student));
  }

  @Post('awards')
  async grant(@Req() request: AuthRequest, @Param('org') raw: string, @Body() body: unknown) {
    const org = parse(uuid, raw);
    const actor = await this.access.authorize(request, org, 'martial_arts.graduation.manage', true);
    return this.achievements.grant(org, actor, parse(recognitionInput, body));
  }

  @Put('awards/:id')
  async correct(@Req() request: AuthRequest, @Param('org') raw: string, @Param('id') id: string, @Body() body: unknown) {
    const org = parse(uuid, raw);
    const actor = await this.access.authorize(request, org, 'martial_arts.graduation.manage', true);
    return this.achievements.correct(org, parse(uuid, id), actor, parse(awardCorrectionInput, body));
  }
}
