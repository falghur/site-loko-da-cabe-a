import type { z } from "zod";
import { ArgumentsHost, BadRequestException, Body, Catch, Controller, Get, Header, HttpException, Inject, Param, Post, Put, Query, Req, UseFilters } from '@nestjs/common';
import type { AuthRequest } from '../../../core/auth/auth-request.js';
import { parse } from '../../automotive/inventory/contracts.js';
import { SchoolAccess } from './access.js';
import { editorialInput, disciplineInput, instructorInput, settingsInput, uuid } from './contracts.js';
import { SchoolContent } from './service.js';
import { SchoolMedia } from '../media/service.js';

const fieldLabels: Record<string, string> = {
  name: "Nome", slug: "Endereço público", displayOrder: "Ordem de exibição", summary: "Resumo",
  description: "Descrição", history: "História", benefits: "Benefícios", audience: "Público-alvo",
  photoMediaId: "Foto", phone: "Telefone", email: "E-mail", whatsapp: "WhatsApp", telephone: "Telefone",
};
function validateContent<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  throw new BadRequestException(result.error.issues.map((issue) => {
    const key = String(issue.path[0] ?? "");
    const label = fieldLabels[key] ?? key;
    if (key === "slug") return "Endereço público: use minúsculas, números e hífens entre as palavras.";
    if (key === "phone" || key === "telephone" || key === "whatsapp") return `${label}: informe o DDD e o número válido.`;
    if (key === "displayOrder") return "Ordem de exibição: informe um inteiro de 0 a 2147483647.";
    if (issue.code === "too_big" && issue.origin === "string") return `${label}: use até ${issue.maximum} caracteres.`;
    if (issue.code === "too_small" && issue.origin === "string") return `${label}: preencha este campo.`;
    if (key === "email") return "E-mail: informe um endereço válido.";
    return label ? `${label}: confira o valor informado.` : "Revise os campos do formulário.";
  }).join(" "));
}

@Catch()
export class SchoolErrors {
  catch(error: unknown, host: ArgumentsHost) {
    const reply=host.switchToHttp().getResponse<{header(name:string,value:string):void;status(code:number):{send(body:unknown):void}}>();
    const cause = error instanceof Error ? error.cause : undefined;
    if (cause && typeof cause === "object" && "code" in cause && cause.code === "23505" &&
      "constraint" in cause && typeof cause.constraint === "string" && cause.constraint.includes("disciplines") && cause.constraint.includes("slug")) {
      reply.header("Cache-Control","no-store"); reply.status(409).send({erro:"Endereço público: esse slug já está em uso. Escolha outro."}); return;
    }
    if (cause && typeof cause === "object" && "code" in cause && cause.code === "23514" &&
      "constraint" in cause && typeof cause.constraint === "string" && cause.constraint.startsWith("fixed_modalities_")) {
      reply.header("Cache-Control","no-store"); reply.status(409).send({erro:"Use somente Krav Maga Bukan e Shen Zhen Tao. Vínculos históricos foram preservados."}); return;
    }
    const code=error instanceof HttpException?error.getStatus():503;
    const body=error instanceof HttpException?error.getResponse():undefined;
    const message=typeof body==='string'?body:body && typeof body==='object' && 'message' in body && typeof body.message==='string'?body.message:'Serviço temporariamente indisponível.';
    reply.header('Cache-Control','no-store'); reply.status(code).send({erro:code>=500?'Serviço temporariamente indisponível.':message});
  }
}
@Controller('admin/martial-arts/:organizationId')
@UseFilters(SchoolErrors)
export class AdminSchoolContentController {
  constructor(@Inject(SchoolAccess) private readonly access:SchoolAccess,@Inject(SchoolContent) private readonly content:SchoolContent) {}
  @Get('editorial') @Header('Cache-Control','no-store, private')
  async editorial(@Req() req:AuthRequest,@Param('organizationId') raw:string,@Query('plans') plans:string){
    const org=parse(uuid,raw);
    await this.access.authorize(req,org,'martial_arts.settings.manage');
    if(plans==='yes')await this.access.authorize(req,org,'martial_arts.plans.read');
    return this.content.editorialOptions(org,plans==='yes');
  }
  @Put('editorial') @Header('Cache-Control','no-store, private')
  async edit(@Req() req:AuthRequest,@Param('organizationId') raw:string,@Body() body:unknown){
    const org=parse(uuid,raw),actor=await this.access.authorize(req,org,'martial_arts.settings.manage',true);
    const v=parse(editorialInput,body);
    if(v.content.plan)await this.access.authorize(req,org,'martial_arts.plans.manage',true);
    return this.content.saveEditorial(org,actor,v);
  }
  @Get('settings') @Header('Cache-Control','no-store, private')
  async settings(@Req() req:AuthRequest,@Param('organizationId') raw:string) {const org=parse(uuid,raw);await this.access.authorize(req,org,'martial_arts.settings.read');return this.content.settings(org);}
  @Put('settings') @Header('Cache-Control','no-store, private')
  async save(@Req() req:AuthRequest,@Param('organizationId') raw:string,@Body() body:unknown) {const org=parse(uuid,raw);const actor=await this.access.authorize(req,org,'martial_arts.settings.manage',true);return this.content.saveSettings(org,actor,validateContent(settingsInput,body));}
  @Get('disciplines') @Header('Cache-Control','no-store, private')
  async disciplines(@Req() req:AuthRequest,@Param('organizationId') raw:string) {const org=parse(uuid,raw);await this.access.authorize(req,org,'martial_arts.disciplines.read');return this.content.disciplines(org,false);}
  @Post('disciplines') @Header('Cache-Control','no-store, private')
  async create(@Req() req:AuthRequest,@Param('organizationId') raw:string,@Body() body:unknown) {const org=parse(uuid,raw);const actor=await this.access.authorize(req,org,'martial_arts.disciplines.manage',true);return this.content.createDiscipline(org,actor,validateContent(disciplineInput,body));}
  @Put('disciplines/:id') @Header('Cache-Control','no-store, private')
  async updateDiscipline(@Req() req:AuthRequest,@Param('organizationId') raw:string,@Param('id') rawId:string,@Body() body:unknown) {const org=parse(uuid,raw),id=parse(uuid,rawId);const actor=await this.access.authorize(req,org,'martial_arts.disciplines.manage',true);return this.content.updateDiscipline(org,id,actor,validateContent(disciplineInput,body));}
  @Get('instructors') @Header('Cache-Control','no-store, private')
  async instructors(@Req() req:AuthRequest,@Param('organizationId') raw:string) {const org=parse(uuid,raw);await this.access.authorize(req,org,'martial_arts.instructors.read');return this.content.instructors(org,false);}
  @Get('instructor-users') @Header('Cache-Control','no-store, private')
  async instructorUsers(@Req() req:AuthRequest,@Param('organizationId') raw:string) {const org=parse(uuid,raw);await this.access.authorize(req,org,'martial_arts.instructors.manage');return this.content.instructorUsers(org);}
  @Post('instructors') @Header('Cache-Control','no-store, private')
  async createInstructor(@Req() req:AuthRequest,@Param('organizationId') raw:string,@Body() body:unknown) {const org=parse(uuid,raw);const actor=await this.access.authorize(req,org,'martial_arts.instructors.manage',true);return this.content.saveInstructor(org,null,actor,validateContent(instructorInput,body));}
  @Put('instructors/:id') @Header('Cache-Control','no-store, private')
  async updateInstructor(@Req() req:AuthRequest,@Param('organizationId') raw:string,@Param('id') rawId:string,@Body() body:unknown) {const org=parse(uuid,raw),id=parse(uuid,rawId);const actor=await this.access.authorize(req,org,'martial_arts.instructors.manage',true);return this.content.saveInstructor(org,id,actor,validateContent(instructorInput,body));}
}
@Controller('public/martial-arts')
@UseFilters(SchoolErrors)
export class PublicSchoolContentController {
  constructor(@Inject(SchoolAccess) private readonly access:SchoolAccess,@Inject(SchoolContent) private readonly content:SchoolContent,@Inject(SchoolMedia) private readonly media:SchoolMedia) {}
  @Get('content') @Header('Cache-Control','no-store')
  async get(@Query('organization') raw:string) {
    const org=parse(uuid,raw); if(!await this.access.isSchool(org)) return {school:null,disciplines:[],instructors:[],schedule:[],scheduleExceptions:[],gallery:[]};
    const settings=await this.content.settings(org);
    if(!settings || !settings.published) return {school:null,disciplines:[],instructors:[],schedule:[],scheduleExceptions:[],gallery:[]};
    const {name,introduction,history,philosophy,valuesText,homepageText,telephone,whatsapp,whatsappMessage,email,address,socialUrl,socialLinks,businessHours,experimentalEnabled,homepageHeroMediaId,aboutSchoolMediaId,trialClassMediaId}=settings;
    const disciplines=(await this.content.disciplines(org,true)).map(({id,slug,name,summary,description,history,benefits,audience,displayOrder,photoMediaId,photoAlt,photoWidth,photoHeight})=>({id,slug,name,summary,description,history,benefits,audience,displayOrder,photoMediaId,photoAlt,photoWidth,photoHeight}));
    const instructors=(await this.content.instructors(org,true)).map(({id,name,teachingTitle,ranks,classIds,biography,qualifications,graduation,photoMediaId,photoAlt,photoWidth,photoHeight})=>({id,name,teachingTitle,ranks,classIds,biography,qualifications,graduation,photoMediaId,photoAlt,photoWidth,photoHeight}));
    const gallery=(await this.media.list(org,true)).map(({id,alt,width,height,album,modality})=>({id,alt,width,height,album,modality}));
    const assignedImage=(id:unknown)=>typeof id==='string'?gallery.find(photo=>photo.id===id)??null:null;
    const [editorial,belts]=await Promise.all([this.content.publicEditorial(org,disciplines.map(d=>String(d.id)),gallery.map(p=>String(p.id))),this.content.publicBelts(org)]);
    return {editorial,belts,school:{name,introduction,history,philosophy,valuesText,homepageText,telephone,whatsapp,whatsappMessage,email,address,socialUrl,socialLinks:socialLinks??(socialUrl?[{name:'Rede social',url:socialUrl}]:[]),businessHours,experimentalEnabled},sectionImages:{homepageHero:assignedImage(homepageHeroMediaId),aboutSchool:assignedImage(aboutSchoolMediaId),trialClass:assignedImage(trialClassMediaId)},disciplines,instructors,schedule:await this.content.publicSchedule(org),scheduleExceptions:await this.content.publicScheduleExceptions(org),gallery};
  }
}
