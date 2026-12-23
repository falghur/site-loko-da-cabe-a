import {Body,Controller,Get,Header,Inject,Param,Put,Query,Req,UseFilters} from "@nestjs/common";
import {z} from "zod";
import type {AuthRequest} from "../../../core/auth/auth-request.js";
import {InventoryErrors} from "../inventory/controller.js";
import {Vehicles} from "../inventory/vehicles.js";
import {InventoryAccess} from "../inventory/access.js";
import {parse,uuid} from "../inventory/contracts.js";
import {missing} from "../inventory/sql.js";
import {CommercialRecords,kindSchema,permissions} from "./records.js";

@Controller()
@UseFilters(InventoryErrors)
export class RecordsController{
 constructor(@Inject(Vehicles) private readonly inventory:Vehicles,@Inject(InventoryAccess) private readonly access:InventoryAccess,@Inject(CommercialRecords) private readonly records:CommercialRecords){}
 @Get("admin/automotive/:org/costs/:id")
 @Header("Cache-Control","private, no-store")
 async costs(@Req() req:AuthRequest,@Param("org") org:string,@Param("id") id:string){
   await this.access.authorize(req,parse(uuid,org),"automotive.costs.manage");
   return this.records.costs(org,parse(uuid,id));
 }
 @Get("admin/automotive/:org/operations")
 @Header("Cache-Control","private, no-store")
 async indicators(@Req() req:AuthRequest,@Param("org") org:string,@Query() params:unknown){
   await this.access.authorize(req,parse(uuid,org),"automotive.vehicles.read");
   const q=parse(z.strictObject({category:z.string().max(32),status:z.string().max(32),from:z.iso.date(),to:z.iso.date()}).refine(q=>q.from<=q.to),params);
   return this.records.indicators(org,q.category,q.status,q.from,q.to,(await this.access.notificationPermissions(req,org)).includes("automotive.leads.read"));
 }
 @Get("admin/automotive/:org/team")
 @Header("Cache-Control","private, no-store")
 async team(@Req() req:AuthRequest,@Param("org") raw:string){
   const org=parse(uuid,raw);
   await this.access.authorize(req,org,"automotive.deals.manage");
   return this.records.team(org);
 }
 @Get("admin/automotive/:org/profile/:id")
 @Header("Cache-Control","private, no-store")
 async profile(@Req() req:AuthRequest,@Param("org") raw:string,@Param("id") id:string){
   const org=parse(uuid,raw);
   const actor=await this.access.authorize(req,org,"automotive.deals.manage");
   await this.access.authorize(req,org,"automotive.leads.read");
   await this.access.authorize(req,org,"automotive.visits.read");
   return this.records.profile(org,parse(uuid,id),actor,await this.access.notificationPermissions(req,org));
 }
 @Get("admin/automotive/:org/records/:type")
 @Header("Cache-Control","private, no-store")
 async list(@Req() req:AuthRequest,@Param("org") raw:string,@Param("type") type:string,@Query() query:unknown){
   const org=parse(uuid,raw),kind=parse(kindSchema,type),q=parse(z.strictObject({parent:z.uuid().optional(),id:z.uuid().optional(),page:z.coerce.number().int().positive().max(10000).optional()}),query);
   const actor=await this.access.authorize(req,org,"automotive."+(kind==="showroom"?"vehicles.read":permissions[kind]));
   if(kind==="profile"){
     await this.access.authorize(req,org,"automotive.leads.read");
     await this.access.authorize(req,org,"automotive.visits.read");
   }
   const limited=kind==="deal"||kind==="task"||kind==="offer";
   if(limited)await this.access.authorize(req,org,"automotive.leads.read");
   const manager=limited&&(await this.access.notificationPermissions(req,org)).includes("automotive.sales.manage");
   return this.records.list(org,kind,q.id,q.page,q.parent,limited&&!manager?actor:undefined);
 }
 @Put("admin/automotive/:org/records/:type")
 @Header("Cache-Control","private, no-store")
 async save(@Req() req:AuthRequest,@Param("org") raw:string,@Param("type") type:string,@Body() data:unknown){
   const org=parse(uuid,raw),kind=parse(kindSchema,type);
   const actor=await this.access.authorize(req,org,"automotive."+permissions[kind],true);
   if(kind==="profile")await this.access.authorize(req,org,"automotive.visits.read",true);
   if(kind==="deal"||kind==="task"||kind==="profile")await this.access.authorize(req,org,"automotive.leads.read",true);
   const manager=(await this.access.notificationPermissions(req,org)).includes("automotive.sales.manage");
   if(kind==="review"&&(data as {payload?:{acquired?:boolean}})?.payload?.acquired)await this.access.authorize(req,org,"automotive.vehicles.create",true);
   if(kind==="sale"){
     await this.access.authorize(req,org,"automotive.vehicles.status.manage",true);
     await this.access.authorize(req,org,"automotive.deals.manage",true);
     if((data as {revision?:number})?.revision)await this.access.authorize(req,org,"automotive.vehicles.status.correct",true);
     if((data as {payload?:{offer?:string}})?.payload?.offer)await this.access.authorize(req,org,"automotive.offers.manage",true);
   }
   if((kind==="sale"||kind==="offer")&&((data as {payload?:{trade?:boolean;useTrade?:boolean}})?.payload?.trade||(data as {payload?:{useTrade?:boolean}})?.payload?.useTrade))await this.access.authorize(req,org,"automotive.trade.manage",true);
   return this.records.save(org,actor,kind,data,manager,this.inventory);
 }
 @Get("admin/automotive/:org/offer/:id")
 @Header("Cache-Control","private, no-store")
 async link(@Req() req:AuthRequest,@Param("org") org:string,@Param("id") id:string){
   const actor=await this.access.authorize(req,parse(uuid,org),"automotive.offers.manage");
   const manager=(await this.access.notificationPermissions(req,org)).includes("automotive.sales.manage");
   return this.records.offer(org,parse(uuid,id),undefined,manager?undefined:actor);
 }
 @Put("public/automotive/:org/offer/:id")
 @Header("Cache-Control","private, no-store")
 async offer(@Param("org") org:string,@Param("id") id:string,@Body() data:unknown){
   if(!await this.access.publicOrganization(parse(uuid,org)))throw missing();
   return this.records.offer(org,parse(uuid,id),parse(z.strictObject({token:z.string().regex(/^[A-Za-z0-9_-]{43}$/)}),data).token);
 }
 @Get("public/automotive/:org/reading")
 @Header("Cache-Control","no-store")
 async reading(@Param("org") raw:string,@Query() query:unknown){
   const org=parse(uuid,raw);if(!await this.access.publicOrganization(org))throw missing();
   const q=parse(z.strictObject({kind:z.enum(["guide","delivery"]),page:z.coerce.number().int().min(1).max(10000),id:z.uuid().optional(),slug:z.string().max(120).optional()}),query);
   return this.records.editorial(org,q.kind,q.page,q.slug,q.id);
 }
 @Get("public/automotive/:org/discovery")
 @Header("Cache-Control","no-store")
 async discovery(@Param("org") raw:string){
   const org=parse(uuid,raw);if(!await this.access.publicOrganization(org))throw missing();
   return this.records.publicContent(org);
 }
}
