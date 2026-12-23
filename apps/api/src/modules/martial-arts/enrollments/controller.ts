import { Body, Controller, Get, Header, Inject, Param, Post, Put, Query, Req, UseFilters } from '@nestjs/common';
import { z } from 'zod';
import type { AuthRequest } from '../../../core/auth/auth-request.js';
import { parse } from '../../automotive/inventory/contracts.js';
import { SchoolAccess } from '../content/access.js';
import { uuid } from '../content/contracts.js';
import { SchoolErrors } from '../content/controller.js';
import { listing } from '../students/contracts.js';
import { agreementInput, enrollmentInput } from './contracts.js';
import { Enrollments } from './service.js';
const agreementOptionsQuery=z.strictObject({studentId:uuid.optional()});
@Controller('admin/martial-arts/:organizationId/enrollments') @UseFilters(SchoolErrors)
export class EnrollmentsController {
 constructor(@Inject(SchoolAccess) private readonly access:SchoolAccess,@Inject(Enrollments) private readonly enrollments:Enrollments){}
 @Get() @Header('Cache-Control','no-store, private') async list(@Req() req:AuthRequest,@Param('organizationId') raw:string,@Query() query:unknown){const org=parse(uuid,raw);await this.access.authorize(req,org,'martial_arts.enrollments.read');const q=parse(listing.extend({studentId:uuid.optional(),classId:uuid.optional()}),query);
    return this.enrollments.list(org,q.page,q.studentId,q.classId);}
 @Get('agreements/options') @Header('Cache-Control','no-store, private') async agreementOptions(@Req() req:AuthRequest,@Param('organizationId') raw:string,@Query() query:unknown){const org=parse(uuid,raw);await this.access.authorize(req,org,'martial_arts.enrollments.read');await this.access.authorize(req,org,'martial_arts.plans.read');const v=parse(agreementOptionsQuery,query);return this.enrollments.agreementOptions(org,v.studentId??null);}
 @Post('agreements') @Header('Cache-Control','no-store, private') async createAgreement(@Req() req:AuthRequest,@Param('organizationId') raw:string,@Body() body:unknown){const org=parse(uuid,raw);const actor=await this.access.authorize(req,org,'martial_arts.enrollments.manage',true);await this.access.authorize(req,org,'martial_arts.charges.manage',true);return this.enrollments.createAgreement(org,actor,parse(agreementInput,body));}
 @Get(':id') @Header('Cache-Control','no-store, private') async detail(@Req() req:AuthRequest,@Param('organizationId') raw:string,@Param('id') rawId:string){const org=parse(uuid,raw);await this.access.authorize(req,org,'martial_arts.enrollments.read');return this.enrollments.detail(org,parse(uuid,rawId));}
 @Post() @Header('Cache-Control','no-store, private') async create(@Req() req:AuthRequest,@Param('organizationId') raw:string,@Body() body:unknown){const org=parse(uuid,raw);const actor=await this.access.authorize(req,org,'martial_arts.enrollments.manage',true);return this.enrollments.save(org,null,actor,parse(enrollmentInput,body));}
 @Put(':id') @Header('Cache-Control','no-store, private') async update(@Req() req:AuthRequest,@Param('organizationId') raw:string,@Param('id') rawId:string,@Body() body:unknown){const org=parse(uuid,raw);const actor=await this.access.authorize(req,org,'martial_arts.enrollments.manage',true);const data=parse(enrollmentInput,body);
 if(data.lifecycle&&data.lifecycle.decision!=="keep")await this.access.authorize(req,org,"martial_arts.charges.manage",true);
 return this.enrollments.save(org,parse(uuid,rawId),actor,data);}
}
