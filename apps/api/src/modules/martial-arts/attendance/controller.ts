import {AttendanceWindows,policyInput} from './windows.js';
import { BadRequestException, Body, Controller, Get, Header, Inject, Param, Post, Put, Query, Req, UseFilters } from '@nestjs/common';
import { z } from 'zod';
import type { AuthRequest } from '../../../core/auth/auth-request.js';
import { parse } from '../../automotive/inventory/contracts.js';
import { SchoolAccess } from '../content/access.js';
import { uuid } from '../content/contracts.js';
import { SchoolErrors } from '../content/controller.js';
import { closureInput,markInput,sessionInput } from './contracts.js';
import { Attendance } from './service.js';
const range=z.strictObject({from:z.iso.date(),to:z.iso.date()}).refine(v=>v.from<=v.to);
@Controller('admin/martial-arts/:organizationId') @UseFilters(SchoolErrors)
export class AttendanceController {
 constructor(@Inject(SchoolAccess) private readonly access:SchoolAccess,@Inject(Attendance) private readonly attendance:Attendance,
 @Inject(AttendanceWindows) private readonly windows:AttendanceWindows){}
 @Get('attendance-policy') @Header('Cache-Control','no-store, private')
 async policy(@Req() req:AuthRequest,@Param('organizationId') raw:string){
  const org=parse(uuid,raw);
  await this.access.authorize(req,org,'martial_arts.attendance.manage');
  return this.windows.policy(org);
 }
 @Put('attendance-policy') @Header('Cache-Control','no-store, private')
 async configure(@Req() req:AuthRequest,@Param('organizationId') raw:string,@Body() input:unknown){
  const org=parse(uuid,raw);
  const actor=await this.access.authorize(req,org,'martial_arts.attendance.manage',true);
  await this.access.authorize(req,org,'martial_arts.classes.manage',true);
  return this.windows.configure(org,actor,parse(policyInput,input));
 }
 @Get('classes/:classId/attendance/history') @Header('Cache-Control','no-store, private') async classHistory(@Req() req:AuthRequest,@Param('organizationId') raw:string,@Param('classId') rawClassId:string,@Query() query:unknown){const org=parse(uuid,raw),classId=parse(uuid,rawClassId);const dates=parse(range,query);const days=(Date.parse(dates.to)-Date.parse(dates.from))/86400000;if(days>366)throw new BadRequestException('Intervalo máximo de 366 dias.');await this.access.authorizeClassAttendance(req,org,classId);return this.attendance.classHistory(org,classId,dates.from,dates.to);}
 @Get('sessions') @Header('Cache-Control','no-store, private') async sessions(@Req() req:AuthRequest,@Param('organizationId') raw:string,@Query() query:unknown){const org=parse(uuid,raw);const dates=parse(range,query);const days=(Date.parse(dates.to)-Date.parse(dates.from))/86400000;if(days>366)throw new BadRequestException('Intervalo máximo de 366 dias.');let assignedTo:string|undefined;try{await this.access.authorize(req,org,'martial_arts.attendance.read');}catch(error){assignedTo=await this.access.authorize(req,org,'martial_arts.attendance.assigned.read');}return this.attendance.sessions(org,dates.from,dates.to,assignedTo);}
 @Post("sessions/closure") @Header("Cache-Control","no-store, private")
 async closePeriod(@Req() req:AuthRequest,@Param("organizationId") raw:string,@Body() body:unknown){
   const org=parse(uuid,raw),actor=await this.access.authorize(req,org,"martial_arts.classes.manage",true);
   return this.attendance.closePeriod(org,actor,parse(closureInput,body));
 }
 @Post('sessions') @Header('Cache-Control','no-store, private') async create(@Req() req:AuthRequest,@Param('organizationId') raw:string,@Body() body:unknown){const org=parse(uuid,raw);const actor=await this.access.authorize(req,org,'martial_arts.classes.manage',true);return this.attendance.saveSession(org,null,actor,parse(sessionInput,body));}
 @Put('sessions/:id') @Header('Cache-Control','no-store, private') async update(@Req() req:AuthRequest,@Param('organizationId') raw:string,@Param('id') rawId:string,@Body() body:unknown){const org=parse(uuid,raw);const actor=await this.access.authorize(req,org,'martial_arts.classes.manage',true);return this.attendance.saveSession(org,parse(uuid,rawId),actor,parse(sessionInput,body));}
 @Get('sessions/:id/attendance') @Header('Cache-Control','no-store, private') async roster(@Req() req:AuthRequest,@Param('organizationId') raw:string,@Param('id') rawId:string){const org=parse(uuid,raw);const id=parse(uuid,rawId);await this.access.authorizeAttendance(req,org,id,false);return this.attendance.roster(org,id);}
 @Put('sessions/:id/attendance') @Header('Cache-Control','no-store, private') async mark(@Req() req:AuthRequest,@Param('organizationId') raw:string,@Param('id') rawId:string,@Body() body:unknown){const org=parse(uuid,raw);const id=parse(uuid,rawId);const input=parse(markInput,body);const actor=await this.access.authorizeAttendance(req,org,id,true);if(input.creditKind!=='regular')await this.access.authorize(req,org,'martial_arts.attendance.manage',true);return this.attendance.mark(org,id,actor,input);}
 @Get('students/:id/attendance') @Header('Cache-Control','no-store, private') async history(@Req() req:AuthRequest,@Param('organizationId') raw:string,@Param('id') rawId:string,@Query() query:unknown){const org=parse(uuid,raw);await this.access.authorize(req,org,'martial_arts.attendance.read');const dates=parse(range,query);return this.attendance.history(org,parse(uuid,rawId),dates.from,dates.to);}
}
