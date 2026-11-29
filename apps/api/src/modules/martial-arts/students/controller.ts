import { Body, Controller, Get, Header, Inject, Param, Post, Put, Query, Req, UseFilters } from '@nestjs/common';
import type { AuthRequest } from '../../../core/auth/auth-request.js';
import { parse } from '../../automotive/inventory/contracts.js';
import { SchoolAccess } from '../content/access.js';
import { uuid } from '../content/contracts.js';
import { SchoolErrors } from '../content/controller.js';
import { guardianInput, guardianLink, listing, studentInput } from './contracts.js';
import { Students } from './service.js';
@Controller('admin/martial-arts/:organizationId')
@UseFilters(SchoolErrors)
export class StudentsController {
  constructor(@Inject(SchoolAccess) private readonly access:SchoolAccess,@Inject(Students) private readonly students:Students) {}
  @Get('students') @Header('Cache-Control','no-store, private') async list(@Req() req:AuthRequest,@Param('organizationId') raw:string,@Query() query:unknown){const org=parse(uuid,raw);await this.access.authorize(req,org,'martial_arts.students.read');return this.students.list(org,parse(listing,query));}
  @Get('students/:id') @Header('Cache-Control','no-store, private') async detail(@Req() req:AuthRequest,@Param('organizationId') raw:string,@Param('id') rawId:string){const org=parse(uuid,raw);await this.access.authorize(req,org,'martial_arts.students.read');await this.access.authorize(req,org,'martial_arts.guardians.read');return this.students.detail(org,parse(uuid,rawId));}
  @Post('students') @Header('Cache-Control','no-store, private') async create(@Req() req:AuthRequest,@Param('organizationId') raw:string,@Body() body:unknown){const org=parse(uuid,raw);const actor=await this.access.authorize(req,org,'martial_arts.students.manage',true);return this.students.save(org,null,actor,parse(studentInput,body));}
  @Put('students/:id') @Header('Cache-Control','no-store, private') async update(@Req() req:AuthRequest,@Param('organizationId') raw:string,@Param('id') rawId:string,@Body() body:unknown){const org=parse(uuid,raw);const actor=await this.access.authorize(req,org,'martial_arts.students.manage',true);return this.students.save(org,parse(uuid,rawId),actor,parse(studentInput,body));}
  @Get('guardians') @Header('Cache-Control','no-store, private') async guardians(@Req() req:AuthRequest,@Param('organizationId') raw:string,@Query() query:unknown){const org=parse(uuid,raw);await this.access.authorize(req,org,'martial_arts.guardians.read');return this.students.guardians(org,parse(listing,query).page);}
  @Post('guardians') @Header('Cache-Control','no-store, private') async createGuardian(@Req() req:AuthRequest,@Param('organizationId') raw:string,@Body() body:unknown){const org=parse(uuid,raw);const actor=await this.access.authorize(req,org,'martial_arts.guardians.manage',true);return this.students.saveGuardian(org,null,actor,parse(guardianInput,body));}
  @Put('guardians/:id') @Header('Cache-Control','no-store, private') async updateGuardian(@Req() req:AuthRequest,@Param('organizationId') raw:string,@Param('id') rawId:string,@Body() body:unknown){const org=parse(uuid,raw);const actor=await this.access.authorize(req,org,'martial_arts.guardians.manage',true);return this.students.saveGuardian(org,parse(uuid,rawId),actor,parse(guardianInput,body));}
  @Put('students/:id/guardians') @Header('Cache-Control','no-store, private') async link(@Req() req:AuthRequest,@Param('organizationId') raw:string,@Param('id') rawId:string,@Body() body:unknown){const org=parse(uuid,raw);const actor=await this.access.authorize(req,org,'martial_arts.students.manage',true);await this.access.authorize(req,org,'martial_arts.guardians.manage',true);return this.students.link(org,parse(uuid,rawId),actor,parse(guardianLink,body));}
}
