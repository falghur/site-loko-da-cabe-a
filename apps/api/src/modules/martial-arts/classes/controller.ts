import { z } from "zod";
import { Enrollments } from "../enrollments/service.js";
import { Body, Controller, Get, Header, Inject, Param, Post, Put, Query, Req, UseFilters } from '@nestjs/common';
import type { AuthRequest } from '../../../core/auth/auth-request.js';
import { parse } from '../../automotive/inventory/contracts.js';
import { SchoolAccess } from '../content/access.js';
import { uuid } from '../content/contracts.js';
import { SchoolErrors } from '../content/controller.js';
import { listing } from '../students/contracts.js';
import { classInput } from './contracts.js';
import { Classes } from './service.js';
@Controller('admin/martial-arts/:organizationId/classes')
@UseFilters(SchoolErrors)
export class ClassesController {
 constructor(@Inject(SchoolAccess) private readonly access:SchoolAccess,@Inject(Classes) private readonly classes:Classes, @Inject(Enrollments) private readonly enrollments:Enrollments){}
 @Get() @Header('Cache-Control','no-store, private') async list(@Req() req:AuthRequest,@Param('organizationId') raw:string,@Query() query:unknown){const org=parse(uuid,raw);await this.access.authorize(req,org,'martial_arts.classes.read');const {page,search}=parse(listing,query);return this.classes.list(org,page,search);}
 @Get(':id') @Header('Cache-Control','no-store, private') async detail(@Req() req:AuthRequest,@Param('organizationId') raw:string,@Param('id') rawId:string){const org=parse(uuid,raw);await this.access.authorize(req,org,'martial_arts.classes.read');return this.classes.detail(org,parse(uuid,rawId));}
 @Get(':id/students') @Header('Cache-Control','no-store, private')
 async students(@Req() req: AuthRequest, @Param('organizationId') raw: string, @Param('id') id: string, @Query() query: unknown) {
  const org = parse(uuid, raw);
  for (const permission of ['classes.read','students.read','enrollments.read']) await this.access.authorize(req, org, 'martial_arts.' + permission);
  const { page, search, mode } = parse(listing.omit({ status: true }).extend({ mode: z.enum(['members','eligible','search']).default('members') }), query);
  return this.enrollments.classStudents(org, parse(uuid,id), page, search ?? '', mode);
 }

 @Put(':id/students/:studentId') @Header('Cache-Control','no-store, private')
 async changeStudent(@Req() req: AuthRequest, @Param('organizationId') raw: string, @Param('id') id: string,
  @Param('studentId') studentId: string, @Body() input: unknown) {
  const org = parse(uuid, raw);
  for (const permission of ['classes.read','students.read','enrollments.read']) await this.access.authorize(req, org, 'martial_arts.' + permission);
  const actor = await this.access.authorize(req, org, 'martial_arts.enrollments.manage', true);
  const { assigned } = parse(z.strictObject({assigned:z.boolean()}),input);
  return this.enrollments.setClassStudent(org,parse(uuid,id),parse(uuid,studentId),actor,assigned);
 }

 @Get(':id/schedule-options') @Header('Cache-Control','no-store, private') async scheduleOptions(@Req() req:AuthRequest,@Param('organizationId') raw:string,@Param('id') rawId:string){const org=parse(uuid,raw);await this.access.authorize(req,org,'martial_arts.classes.read');return this.classes.scheduleOptions(org,parse(uuid,rawId));}
 @Post() @Header('Cache-Control','no-store, private') async create(@Req() req:AuthRequest,@Param('organizationId') raw:string,@Body() body:unknown){const org=parse(uuid,raw);const actor=await this.access.authorize(req,org,'martial_arts.classes.manage',true);return this.classes.save(org,null,actor,parse(classInput,body));}
 @Put(':id') @Header('Cache-Control','no-store, private') async update(@Req() req:AuthRequest,@Param('organizationId') raw:string,@Param('id') rawId:string,@Body() body:unknown){const org=parse(uuid,raw);const actor=await this.access.authorize(req,org,'martial_arts.classes.manage',true);return this.classes.save(org,parse(uuid,rawId),actor,parse(classInput,body));}
}
