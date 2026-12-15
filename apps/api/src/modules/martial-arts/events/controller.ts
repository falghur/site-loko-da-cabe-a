import { BadRequestException, Body, Controller, ForbiddenException, Get, Header, Inject, Param, Post, Put, Req, UseFilters } from "@nestjs/common";
import type { AuthRequest } from "../../../core/auth/auth-request.js";
import { SchoolAccess } from "../content/access.js";
import { parse } from "../../automotive/inventory/contracts.js";
import { uuid } from "../content/contracts.js";
import { SchoolErrors } from "../content/controller.js";
import { PortalErrors } from "../portal/controller.js";
import { PortalAuth } from "../portal/auth.service.js";
import { cookie, csrf, requestHeader } from "../../../core/auth/auth-request.js";
import { registrationInput, adminRegistrationInput, attendanceBatchInput, attendanceInput, decisionInput, eventInput } from "./contracts.js";
import { SchoolEvents } from "./service.js";

const read=(schema:{safeParse(v:unknown):any},v:unknown)=>{const x=schema.safeParse(v);if(!x.success)throw new BadRequestException(x.error.issues.map((i:any)=>i.message).join(" "));return x.data;};
function portalCookie(secure:boolean,kind:"session"){return `${secure?"__Host-":""}martial_portal_${kind}`;}
function bridge(req:AuthRequest,mutation=false){const origin=process.env.MARTIAL_ARTS_APP_ORIGIN??"";let secure=false;try{const u=new URL(origin);if(u.origin!==origin)throw new Error();secure=u.protocol==="https:";}catch{throw new ForbiddenException("Portal indisponível.");}if(requestHeader(req,"x-auth-bridge")!==process.env.AUTH_BRIDGE_KEY||(mutation&&requestHeader(req,"origin")!==origin))throw new ForbiddenException("Solicitação não autorizada.");return secure;}

@Controller("admin/martial-arts/:org/events") @UseFilters(SchoolErrors)
export class AdminSchoolEventsController {
 constructor(@Inject(SchoolAccess) private readonly access:SchoolAccess,@Inject(SchoolEvents) private readonly events:SchoolEvents){}
 @Get() @Header("Cache-Control","no-store, private") async list(@Req() req:AuthRequest,@Param("org") raw:string){const org=parse(uuid,raw);await this.access.authorize(req,org,"martial_arts.events.read");return this.events.list(org);}
 @Get("options") async options(@Req() req:AuthRequest,@Param("org") raw:string){const org=parse(uuid,raw);await this.access.authorize(req,org,"martial_arts.events.read");return this.events.options(org);}
 @Post() async create(@Req() req:AuthRequest,@Param("org") raw:string,@Body() body:unknown){const org=parse(uuid,raw);const actor=await this.access.authorize(req,org,"martial_arts.events.manage",true);return this.events.save(org,actor,null,read(eventInput,body));}
 @Put(":id") async update(@Req() req:AuthRequest,@Param("org") raw:string,@Param("id") id:string,@Body() body:unknown){const org=parse(uuid,raw);const actor=await this.access.authorize(req,org,"martial_arts.events.manage",true);return this.events.save(org,actor,parse(uuid,id),read(eventInput,body));}
 @Get(":id/registrations") async registrations(@Req() req:AuthRequest,@Param("org") raw:string,@Param("id") id:string){const org=parse(uuid,raw);await this.access.authorize(req,org,"martial_arts.events.read");return this.events.adminRegistrations(org,parse(uuid,id));}
 @Post(":id/registrations") async adminRegistration(@Req() req:AuthRequest,@Param("org") raw:string,@Param("id") id:string,@Body() body:unknown){const org=parse(uuid,raw);const actor=await this.access.authorize(req,org,"martial_arts.events.manage",true);return this.events.register(org,parse(uuid,id),actor,read(adminRegistrationInput,body),"admin",actor);}
 @Put("registrations/:id/decision") async decision(@Req() req:AuthRequest,@Param("org") raw:string,@Param("id") id:string,@Body() body:unknown){const org=parse(uuid,raw);const actor=await this.access.authorize(req,org,"martial_arts.events.manage",true);return this.events.decide(org,parse(uuid,id),actor,read(decisionInput,body));}
 @Put("registrations/:id/attendance") async attendance(@Req() req:AuthRequest,@Param("org") raw:string,@Param("id") id:string,@Body() body:unknown){const org=parse(uuid,raw);const actor=await this.access.authorize(req,org,"martial_arts.events.attendance",true);return this.events.attendance(org,parse(uuid,id),actor,read(attendanceInput,body));}
 @Post(":id/attendance/batch") async batch(@Req() req:AuthRequest,@Param("org") raw:string,@Param("id") id:string,@Body() body:unknown){const org=parse(uuid,raw);const actor=await this.access.authorize(req,org,"martial_arts.events.attendance",true);const input=read(attendanceBatchInput,body);return this.events.attendanceBatch(org,parse(uuid,id),actor,input);}
}

@Controller("portal") @UseFilters(PortalErrors)
export class PortalSchoolEventsController {
 constructor(@Inject(PortalAuth) private readonly auth:PortalAuth,@Inject(SchoolEvents) private readonly events:SchoolEvents){}
 private async session(req:AuthRequest,mutation=false){const secure=bridge(req,mutation),{row,csrf:token}=await this.auth.session(cookie(req,portalCookie(secure,"session")));if(mutation)csrf(req,token);return row;}
 @Get("dependents/:studentId/events") @Header("Cache-Control","no-store, private") async list(@Req() req:AuthRequest,@Param("studentId") raw:string){const student=parse(uuid,raw),session=await this.session(req);const dependent=(await this.auth.dependents(session.userId)).dependents.find(x=>x.id===student);if(!dependent?.academicAccess)throw new ForbiddenException("Acesso acadêmico não autorizado.");return this.events.portalEvents(await this.auth.organizationId(),student);}
 @Post("dependents/:studentId/events/:eventId/registrations") async register(@Req() req:AuthRequest,@Param("studentId") raw:string,@Param("eventId") rawEvent:string,@Body() body:unknown){const student=parse(uuid,raw),session=await this.session(req,true);const dependent=(await this.auth.dependents(session.userId)).dependents.find(x=>x.id===student);if(!dependent)throw new ForbiddenException("Aluno não autorizado.");const studentAccount=await this.auth.isStudentAccount(session.userId,student);if(!studentAccount&&!dependent.contractAccess)throw new ForbiddenException("Responsável sem autorização contratual explícita.");const input=read(registrationInput,body);if(input.studentId!==student)throw new BadRequestException("Aluno incompatível.");const org=await this.auth.organizationId();return this.events.register(org,parse(uuid,rawEvent),session.userId,input,studentAccount?"student":"guardian");}
}

@Controller("public/martial-arts/:org/events")
@UseFilters(SchoolErrors)
export class PublicSchoolEventsController {
  constructor(@Inject(SchoolAccess) private readonly access: SchoolAccess,
    @Inject(SchoolEvents) private readonly events: SchoolEvents) {}

  @Get()
  @Header("Cache-Control", "no-store")
  async list(@Param("org") raw: string) {
    const org = parse(uuid, raw);
    return { items: await this.access.isSchool(org) ? await this.events.website(org) : [] };
  }
}
