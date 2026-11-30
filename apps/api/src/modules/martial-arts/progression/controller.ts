import {Body,Controller,Get,Header,Inject,Param,Post,Put,Query,Req,UseFilters} from '@nestjs/common';import type {AuthRequest} from '../../../core/auth/auth-request.js';import {parse} from '../../automotive/inventory/contracts.js';import {SchoolAccess} from '../content/access.js';import {uuid} from '../content/contracts.js';import {SchoolErrors} from '../content/controller.js';import {listing} from '../students/contracts.js';import {levelInput,rosterQuery,batchPromotionInput,promotionInput,examInput,participantInput} from './contracts.js';import {Progression} from './service.js';
@Controller('admin/martial-arts/:organizationId') @UseFilters(SchoolErrors) export class ProgressionController {
 constructor(@Inject(SchoolAccess) private readonly access:SchoolAccess,@Inject(Progression) private readonly progression:Progression){}
 @Get('levels') @Header('Cache-Control','no-store, private') async levels(@Req() r:AuthRequest,@Param('organizationId') raw:string,@Query('discipline') d:string){const o=parse(uuid,raw);await this.access.authorize(r,o,'martial_arts.graduation.read');return this.progression.levels(o,parse(uuid,d));}
 @Post('levels') @Header('Cache-Control','no-store, private') async level(@Req() r:AuthRequest,@Param('organizationId') raw:string,@Body() b:unknown){const o=parse(uuid,raw),a=await this.access.authorize(r,o,'martial_arts.graduation.manage',true);return this.progression.saveLevel(o,null,a,parse(levelInput,b));}
 @Put('levels/:id') @Header('Cache-Control','no-store, private') async updateLevel(@Req() r:AuthRequest,@Param('organizationId') raw:string,@Param('id') id:string,@Body() b:unknown){const o=parse(uuid,raw),a=await this.access.authorize(r,o,'martial_arts.graduation.manage',true);return this.progression.saveLevel(o,parse(uuid,id),a,parse(levelInput,b));}
 @Get('students/:id/progression') @Header('Cache-Control','no-store, private') async history(@Req() r:AuthRequest,@Param('organizationId') raw:string,@Param('id') id:string,@Query('discipline') d:string){const o=parse(uuid,raw);await this.access.authorize(r,o,'martial_arts.graduation.read');return this.progression.history(o,parse(uuid,id),parse(uuid,d));}
 @Get('students/:id/approved-exams') @Header('Cache-Control','no-store, private') async approvedExams(@Req() r:AuthRequest,@Param('organizationId') raw:string,@Param('id') id:string,@Query('discipline') d:string){const o=parse(uuid,raw);await this.access.authorize(r,o,'martial_arts.exams.read');return this.progression.approvedExams(o,parse(uuid,id),parse(uuid,d));}
 @Get('progressions')
 @Header('Cache-Control','no-store, private')
 async roster(@Req() request:AuthRequest,@Param('organizationId') raw:string,@Query() query:unknown){
  const org=parse(uuid,raw);
  await this.access.authorize(request,org,'martial_arts.graduation.read');
  return this.progression.roster(org,parse(rosterQuery,query));
 }
 @Post('progressions') @Header('Cache-Control','no-store, private') async promote(@Req() r:AuthRequest,@Param('organizationId') raw:string,@Body() b:unknown){const o=parse(uuid,raw),a=await this.access.authorize(r,o,'martial_arts.graduation.manage',true);return this.progression.promote(o,a,parse(promotionInput,b));}
 @Get('exams') @Header('Cache-Control','no-store, private') async exams(@Req() r:AuthRequest,@Param('organizationId') raw:string,@Query() query:unknown){const o=parse(uuid,raw);await this.access.authorize(r,o,'martial_arts.exams.read');return this.progression.exams(o,parse(listing,query).page);}
 @Get('exams/:id') @Header('Cache-Control','no-store, private') async examDetail(@Req() r:AuthRequest,@Param('organizationId') raw:string,@Param('id') id:string){const o=parse(uuid,raw);await this.access.authorize(r,o,'martial_arts.exams.read');return this.progression.examDetail(o,parse(uuid,id));}
 @Post('exams') @Header('Cache-Control','no-store, private') async exam(@Req() r:AuthRequest,@Param('organizationId') raw:string,@Body() b:unknown){const o=parse(uuid,raw),a=await this.access.authorize(r,o,'martial_arts.exams.manage',true);return this.progression.saveExam(o,null,a,parse(examInput,b));}
 @Put('exams/:id') @Header('Cache-Control','no-store, private') async updateExam(@Req() r:AuthRequest,@Param('organizationId') raw:string,@Param('id') id:string,@Body() b:unknown){const o=parse(uuid,raw),a=await this.access.authorize(r,o,'martial_arts.exams.manage',true);return this.progression.saveExam(o,parse(uuid,id),a,parse(examInput,b));}
 @Post('exams/:id/promotions')
 @Header('Cache-Control','no-store, private')
 async promoteBatch(@Req() request:AuthRequest,@Param('organizationId') raw:string,@Param('id') exam:string,@Body() body:unknown){
  const org=parse(uuid,raw);
  const actor=await this.access.authorize(request,org,'martial_arts.graduation.manage',true);
  await this.access.authorize(request,org,'martial_arts.exams.read');
  return this.progression.promoteExamBatch(org,parse(uuid,exam),actor,parse(batchPromotionInput,body));
 }
 @Put('exams/:id/participants') @Header('Cache-Control','no-store, private') async participant(@Req() r:AuthRequest,@Param('organizationId') raw:string,@Param('id') id:string,@Body() b:unknown){const o=parse(uuid,raw),a=await this.access.authorize(r,o,'martial_arts.exams.manage',true);return this.progression.participant(o,parse(uuid,id),a,parse(participantInput,b));}
}
