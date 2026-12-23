import { safeEqual } from "@platform/auth-security/security";
import {Body,Controller,ForbiddenException,Get,Header,HttpCode,Inject,Param,Post,Put,Query,Req,UseFilters} from '@nestjs/common';import {z} from 'zod';import {requestHeader,type AuthRequest} from '../../../core/auth/auth-request.js';import {parse} from '../../automotive/inventory/contracts.js';import {SchoolAccess} from '../content/access.js';import {uuid} from '../content/contracts.js';import {SchoolErrors} from '../content/controller.js';import {Inquiries} from './service.js';import {submission,updateInquiry,conversion} from './contracts.js';
const page=z.strictObject({search:z.string().trim().min(2).max(80).optional(),referral:uuid.optional(),page:z.coerce.number().int().min(1).max(10000).default(1)});
@Controller('admin/martial-arts/:organizationId/inquiries') @UseFilters(SchoolErrors) export class AdminInquiriesController{
 constructor(@Inject(SchoolAccess) private readonly access:SchoolAccess,@Inject(Inquiries) private readonly inquiries:Inquiries){}
 @Get() @Header('Cache-Control','no-store, private') async list(@Req() r:AuthRequest,@Param('organizationId') raw:string,@Query() q:unknown){const o=parse(uuid,raw);await this.access.authorize(r,o,'martial_arts.inquiries.read');const filter=parse(page,q);return this.inquiries.list(o,filter.page,filter.referral,filter.search);}
 @Get(':id') @Header('Cache-Control','no-store, private') async detail(@Req() r:AuthRequest,@Param('organizationId') raw:string,@Param('id') id:string){const o=parse(uuid,raw);await this.access.authorize(r,o,'martial_arts.inquiries.read');return this.inquiries.detail(o,parse(uuid,id));}
 @Put(':id') @Header('Cache-Control','no-store, private') async update(@Req() r:AuthRequest,@Param('organizationId') raw:string,@Param('id') id:string,@Body() b:unknown){const o=parse(uuid,raw),a=await this.access.authorize(r,o,'martial_arts.inquiries.manage',true);return this.inquiries.update(o,parse(uuid,id),a,parse(updateInquiry,b));}
 @Post(":id/workflow") @Header("Cache-Control","no-store, private")
 async workflow(@Req() r:AuthRequest,@Param("organizationId") raw:string,@Param("id") id:string,@Body() body:unknown){
   const org=parse(uuid,raw),actor=await this.access.authorize(r,org,"martial_arts.inquiries.manage",true);
   const {action}=parse(z.strictObject({action:z.enum(["assigned","follow_up"])}),body);
   return this.inquiries.manualContact(org,parse(uuid,id),actor,action);
 }
 @Post(":id/manual-contact") @Header("Cache-Control","no-store, private")
 async contact(@Req() r:AuthRequest,@Param("organizationId") raw:string,@Param("id") id:string){
  const org=parse(uuid,raw),actor=await this.access.authorize(r,org,"martial_arts.inquiries.manage",true);
  return this.inquiries.manualContact(org,parse(uuid,id),actor);
 }
 @Post(':id/convert') @Header('Cache-Control','no-store, private') async convert(@Req() r:AuthRequest,@Param('organizationId') raw:string,@Param('id') id:string,@Body() b:unknown){const o=parse(uuid,raw),a=await this.access.authorize(r,o,'martial_arts.inquiries.manage',true);await this.access.authorize(r,o,'martial_arts.students.manage',true);await this.access.authorize(r,o,'martial_arts.guardians.manage',true);await this.access.authorize(r,o,'martial_arts.enrollments.manage',true);return this.inquiries.convert(o,parse(uuid,id),a,parse(conversion,b));}
}
@Controller('public/martial-arts') @UseFilters(SchoolErrors) export class PublicInquiriesController{
 constructor(@Inject(SchoolAccess) private readonly access:SchoolAccess,@Inject(Inquiries) private readonly inquiries:Inquiries){}
 @Post('inquiries') @HttpCode(201) @Header('Cache-Control','no-store') async submit(@Req() r:AuthRequest,@Body() b:unknown){const key = process.env.AUTH_BRIDGE_KEY;
 const origin = process.env.MARTIAL_ARTS_APP_ORIGIN ?? "http://localhost:4322";
 const received = requestHeader(r,"x-auth-bridge");
 if (!key || !/^[A-Za-z0-9_-]{43}$/.test(key) || !received || !safeEqual(key,received) || requestHeader(r,"origin") !== origin)
   throw new ForbiddenException("Solicitação não autorizada.");
 const input=parse(submission,b);if(!await this.access.isSchool(input.organizationId))return {accepted:true};return this.inquiries.submit(input);}
}
