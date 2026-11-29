import { Body, Controller, Delete, Get, Inject, Param, Patch, Post, Put, Req, UseFilters } from "@nestjs/common";
import { z } from "zod";
import type { AuthRequest } from "../../../core/auth/auth-request.js";
import { InventoryAccess } from "./access.js";
import { InventoryErrors } from "./controller.js";
import { parse } from "./contracts.js";
import { VehicleSocialLinks } from "./social-links.js";

const id=z.string().uuid();
const input=z.strictObject({revision:z.number().int().positive(),url:z.string().max(2048).optional(),title:z.string().max(120).nullable().optional()});
const reorder=z.strictObject({revision:z.number().int().positive(),ids:z.array(id).max(20)});
@Controller("admin/automotive/:organizationId/vehicles/:vehicleId/social-links")
@UseFilters(InventoryErrors)
export class AdminVehicleSocialLinksController {
  constructor(@Inject(InventoryAccess) private readonly access:InventoryAccess,@Inject(VehicleSocialLinks) private readonly links:VehicleSocialLinks){}
  private async authorize(req:AuthRequest,orgRaw:string){const org=parse(id,orgRaw);const actor=await this.access.authorize(req,org,"automotive.vehicles.read");return {org,actor};}
  @Get() async list(@Req() req:AuthRequest,@Param("organizationId") raw:string,@Param("vehicleId") vehicle:string){const {org}=await this.authorize(req,raw);return {items:await this.links.list(org,parse(id,vehicle))};}
  @Post() async create(@Req() req:AuthRequest,@Param("organizationId") raw:string,@Param("vehicleId") vehicle:string,@Body() body:unknown){const org=parse(id,raw);const actor=await this.access.authorizeEither(req,org,["automotive.social_links.manage","automotive.vehicles.update"],true);return this.links.mutate(org,parse(id,vehicle),actor,{...parse(input,body),action:"create"});}
  @Put("reorder") async reorder(@Req() req:AuthRequest,@Param("organizationId") raw:string,@Param("vehicleId") vehicle:string,@Body() body:unknown){const org=parse(id,raw);const actor=await this.access.authorizeEither(req,org,["automotive.social_links.manage","automotive.vehicles.update"],true);return this.links.mutate(org,parse(id,vehicle),actor,{...parse(reorder,body),action:"reorder"});}
  @Patch(":linkId") async update(@Req() req:AuthRequest,@Param("organizationId") raw:string,@Param("vehicleId") vehicle:string,@Param("linkId") linkId:string,@Body() body:unknown){const org=parse(id,raw);const actor=await this.access.authorizeEither(req,org,["automotive.social_links.manage","automotive.vehicles.update"],true);return this.links.mutate(org,parse(id,vehicle),actor,{...parse(input,body),id:parse(id,linkId),action:"update"});}
  @Delete(":linkId") async delete(@Req() req:AuthRequest,@Param("organizationId") raw:string,@Param("vehicleId") vehicle:string,@Param("linkId") linkId:string,@Body() body:unknown){const org=parse(id,raw);const actor=await this.access.authorizeEither(req,org,["automotive.social_links.manage","automotive.vehicles.update"],true);const data=parse(z.strictObject({revision:z.number().int().positive()}),body);return this.links.mutate(org,parse(id,vehicle),actor,{...data,id:parse(id,linkId),action:"delete"});}
}
