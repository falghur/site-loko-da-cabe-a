import {studentFilters} from './contracts.js';
import {portraitInput} from "./contracts.js";
import { Body, Controller, Get, Header, Inject, Param, Post, Put, Query, Req, UseFilters } from '@nestjs/common';
import type { AuthRequest } from '../../../core/auth/auth-request.js';
import { parse } from '../../automotive/inventory/contracts.js';
import { SchoolAccess } from '../content/access.js';
import { uuid } from '../content/contracts.js';
import { SchoolErrors } from '../content/controller.js';
import { createStudentInput, emergencyContactInput, guardianInput, guardianLink, listing, sensitiveObservationInput, studentInput } from './contracts.js';
import { Students } from './service.js';
@Controller('admin/martial-arts/:organizationId')
@UseFilters(SchoolErrors)
export class StudentsController {
  constructor(@Inject(SchoolAccess) private readonly access:SchoolAccess,@Inject(Students) private readonly students:Students) {}
  @Get("students/:id/portrait") @Header("Cache-Control","no-store, private")
  async portrait(@Req() req:AuthRequest,@Param("organizationId") raw:string,@Param("id") id:string){
    const org=parse(uuid,raw);
    await this.access.authorize(req,org,"martial_arts.students.sensitive.read");
    await this.access.authorize(req,org,"martial_arts.students.read");
    return this.students.portrait(org,parse(uuid,id));
  }
  @Put("students/:id/portrait") @Header("Cache-Control","no-store, private")
  async writePortrait(@Req() req:AuthRequest,@Param("organizationId") raw:string,@Param("id") id:string,@Body() body:unknown){
    const org=parse(uuid,raw);
    const actor=await this.access.authorize(req,org,"martial_arts.students.sensitive.manage",true);
    await this.access.authorize(req,org,"martial_arts.students.sensitive.read");
    await this.access.authorize(req,org,"martial_arts.students.read");
    await this.access.authorize(req,org,"martial_arts.guardians.read");
    return this.students.changePortrait(org,parse(uuid,id),actor,parse(portraitInput,body));
  }

  @Get("birthdays") @Header("Cache-Control","no-store, private")
  async birthdays(@Req() req:AuthRequest,@Param("organizationId") raw:string){
    const org=parse(uuid,raw);
    await this.access.authorize(req,org,"martial_arts.students.read");
    await this.access.authorize(req,org,"martial_arts.classes.read");
    return this.students.birthdays(org);
  }
  @Get('students') @Header('Cache-Control','no-store, private') async list(@Req() req:AuthRequest,@Param('organizationId') raw:string,@Query() query:unknown){const org=parse(uuid,raw);await this.access.authorize(req,org,'martial_arts.students.read');const filters=parse(studentFilters,query);
    if(filters.classId||filters.disciplineId)await this.access.authorize(req,org,'martial_arts.enrollments.read');
    if(filters.classId)await this.access.authorize(req,org,'martial_arts.classes.read');
    if(filters.disciplineId)await this.access.authorize(req,org,'martial_arts.disciplines.read');
    return this.students.list(org,filters);}
  @Get('students/:id') @Header('Cache-Control','no-store, private') async detail(@Req() req:AuthRequest,@Param('organizationId') raw:string,@Param('id') rawId:string){const org=parse(uuid,raw);await this.access.authorize(req,org,'martial_arts.students.read');await this.access.authorize(req,org,'martial_arts.guardians.read');return this.students.detail(org,parse(uuid,rawId));}
  @Get('students/:id/emergency-contact') @Header('Cache-Control','no-store, private') async emergencyContact(@Req() req:AuthRequest,@Param('organizationId') raw:string,@Param('id') rawId:string){const org=parse(uuid,raw),id=parse(uuid,rawId),actor=await this.access.authorizeEmergencyContact(req,org,id);return this.students.privateField(org,id,actor,'emergency_contact');}
  @Put('students/:id/emergency-contact') @Header('Cache-Control','no-store, private') async saveEmergencyContact(@Req() req:AuthRequest,@Param('organizationId') raw:string,@Param('id') rawId:string,@Body() body:unknown){const org=parse(uuid,raw),id=parse(uuid,rawId),actor=await this.access.authorize(req,org,'martial_arts.students.manage',true);await this.access.authorize(req,org,'martial_arts.guardians.read');await this.access.authorize(req,org,'martial_arts.guardians.manage',true);const input=parse(emergencyContactInput,body);return this.students.savePrivateField(org,id,actor,'emergency_contact',input.value,input.revision);}
  @Get('students/:id/observations') @Header('Cache-Control','no-store, private') async observations(@Req() req:AuthRequest,@Param('organizationId') raw:string,@Param('id') rawId:string){const org=parse(uuid,raw),id=parse(uuid,rawId),actor=await this.access.authorize(req,org,'martial_arts.students.sensitive.read');return this.students.privateField(org,id,actor,'observations');}
  @Put('students/:id/observations') @Header('Cache-Control','no-store, private') async saveObservations(@Req() req:AuthRequest,@Param('organizationId') raw:string,@Param('id') rawId:string,@Body() body:unknown){const org=parse(uuid,raw),id=parse(uuid,rawId),actor=await this.access.authorize(req,org,'martial_arts.students.sensitive.read');await this.access.authorize(req,org,'martial_arts.students.sensitive.manage',true);const input=parse(sensitiveObservationInput,body);return this.students.savePrivateField(org,id,actor,'observations',input.value,input.revision);}
  @Post('students') @Header('Cache-Control','no-store, private')
  async create(@Req() req: AuthRequest, @Param('organizationId') raw: string, @Body() body: unknown) {
    const org = parse(uuid, raw);
    const actor = await this.access.authorize(req, org, 'martial_arts.students.manage', true);
    const input = parse(createStudentInput, body);
    if (input.guardian || input.emergencyContact !== undefined) {
      await this.access.authorize(req, org, 'martial_arts.guardians.read');
      await this.access.authorize(req, org, 'martial_arts.guardians.manage', true);
    }
    if (input.observations !== undefined) {
      await this.access.authorize(req, org, 'martial_arts.students.sensitive.read');
      await this.access.authorize(req, org, 'martial_arts.students.sensitive.manage', true);
    }
    return this.students.create(org, actor, input);
  }
  @Put('students/:id') @Header('Cache-Control','no-store, private') async update(@Req() req:AuthRequest,@Param('organizationId') raw:string,@Param('id') rawId:string,@Body() body:unknown){const org=parse(uuid,raw);const actor=await this.access.authorize(req,org,'martial_arts.students.manage',true);return this.students.save(org,parse(uuid,rawId),actor,parse(studentInput,body));}
  @Get('guardians') @Header('Cache-Control','no-store, private') async guardians(@Req() req:AuthRequest,@Param('organizationId') raw:string,@Query() query:unknown){const org=parse(uuid,raw);await this.access.authorize(req,org,'martial_arts.guardians.read');return this.students.guardians(org,parse(listing,query).page);}
  @Post('guardians') @Header('Cache-Control','no-store, private') async createGuardian(@Req() req:AuthRequest,@Param('organizationId') raw:string,@Body() body:unknown){const org=parse(uuid,raw);const actor=await this.access.authorize(req,org,'martial_arts.guardians.manage',true);return this.students.saveGuardian(org,null,actor,parse(guardianInput,body));}
  @Put('guardians/:id') @Header('Cache-Control','no-store, private') async updateGuardian(@Req() req:AuthRequest,@Param('organizationId') raw:string,@Param('id') rawId:string,@Body() body:unknown){const org=parse(uuid,raw);const actor=await this.access.authorize(req,org,'martial_arts.guardians.manage',true);return this.students.saveGuardian(org,parse(uuid,rawId),actor,parse(guardianInput,body));}
  @Put('students/:id/guardians') @Header('Cache-Control','no-store, private') async link(@Req() req:AuthRequest,@Param('organizationId') raw:string,@Param('id') rawId:string,@Body() body:unknown){const org=parse(uuid,raw);const actor=await this.access.authorize(req,org,'martial_arts.students.manage',true);await this.access.authorize(req,org,'martial_arts.guardians.manage',true);return this.students.link(org,parse(uuid,rawId),actor,parse(guardianLink,body));}
}
