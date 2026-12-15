import {
  ArgumentsHost, Body, Catch, Controller, Get, Header, HttpCode, HttpException, Inject,
  Param, Patch, Post, Put, Query, Req, UseFilters,
} from "@nestjs/common";
import { z } from "zod";
import type { AuthRequest } from "../../../core/auth/auth-request.js";
import { InventoryAccess } from "./access.js";
import { InventoryCatalog } from "./catalog.js";
import {
  action, adminList, dashboardFilters, brandInput, catalogKind, catalogList, correction, draft,
  featureInput, modelInput, pagination, parse, patch, publicList, publicOrg, slug, statusAction, uuid,
} from "./contracts.js";
import { missing } from "./sql.js";
import { Vehicles } from "./vehicles.js";

@Catch()
export class InventoryErrors {
  catch(error: unknown, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse<{
      header(key: string, value: string): void;
      status(code: number): { send(value: unknown): void };
    }>();
    const status = error instanceof HttpException ? error.getStatus() : 503;
    const payload = error instanceof HttpException ? error.getResponse() : undefined;
    const message = typeof payload === "string" ? payload :
      payload && "message" in payload && typeof payload.message === "string" ? payload.message : "Estoque indisponível.";
    const fields = typeof payload === "object" && payload && "fields" in payload ? payload.fields : undefined;
    response.header("Cache-Control", "no-store");
    response.status(status).send({ erro: message, ...(fields ? { fields } : {}) });
  }
}

const prefix = "automotive.";
const catalogInputs = { brands: brandInput, models: modelInput, features: featureInput };
const operations = z.enum(["publish", "hide", "archive", "status", "correct-status"]);

@Controller("admin/automotive/:organizationId")
@UseFilters(InventoryErrors)
export class AdminInventoryController {
  constructor(
    @Inject(InventoryAccess) private readonly access: InventoryAccess,
    @Inject(Vehicles) private readonly vehicles: Vehicles,
    @Inject(InventoryCatalog) private readonly catalog: InventoryCatalog,
  ) {}

  @Get("dashboard")
  @Header("Cache-Control", "no-store, private")
  async dashboard(@Req() req: AuthRequest, @Param("organizationId") raw: string, @Query() query: unknown) {
    const org = parse(uuid, raw);
    await this.access.authorize(req, org, prefix + "vehicles.read");
    return this.vehicles.dashboard(org, parse(dashboardFilters, query));
  }

  @Get("vehicles")
  @Header("Cache-Control", "no-store")
  async list(@Req() req: AuthRequest, @Param("organizationId") raw: string, @Query() query: unknown) {
    const org = parse(uuid, raw);
    await this.access.authorize(req, org, prefix + "vehicles.read");
    return this.vehicles.list(org, parse(adminList, query), false);
  }

  @Get("vehicles/:id")
  @Header("Cache-Control", "no-store")
  async detail(@Req() req: AuthRequest, @Param("organizationId") raw: string, @Param("id") id: string) {
    const org = parse(uuid, raw);
    await this.access.authorize(req, org, prefix + "vehicles.read");
    return this.vehicles.detail(org, parse(uuid, id), false);
  }

  @Get("vehicles/:id/history")
  @Header("Cache-Control", "no-store")
  async history(@Req() req: AuthRequest, @Param("organizationId") raw: string, @Param("id") id: string, @Query() query: unknown) {
    const org = parse(uuid, raw);
    await this.access.authorize(req, org, prefix + "vehicles.read");
    return this.vehicles.history(org, parse(uuid, id), parse(z.strictObject(pagination), query));
  }

  @Post("vehicles")
  @Header("Cache-Control", "no-store")
  async create(@Req() req: AuthRequest, @Param("organizationId") raw: string, @Body() body: unknown) {
    const org = parse(uuid, raw);
    const actor = await this.access.authorize(req, org, prefix + "vehicles.create", true);
    return this.vehicles.create(org, actor, parse(draft, body));
  }

  @Patch("vehicles/:id")
  @Header("Cache-Control", "no-store")
  async update(@Req() req: AuthRequest, @Param("organizationId") raw: string, @Param("id") id: string, @Body() body: unknown) {
    const org = parse(uuid, raw);
    const actor = await this.access.authorize(req, org, prefix + "vehicles.update", true);
    const fields = parse(patch, body);
    return this.vehicles.change(org, actor, parse(uuid, id), fields.revision, { type: "update", fields });
  }

  @Post("vehicles/:id/:operation")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async change(@Req() req: AuthRequest, @Param("organizationId") raw: string, @Param("id") rawId: string,
    @Param("operation") rawOperation: string, @Body() body: unknown) {
    const org = parse(uuid, raw);
    const id = parse(uuid, rawId);
    const operation = parse(operations, rawOperation);
    const permission = {
      publish: "publish", hide: "publish", archive: "archive", status: "status.manage", "correct-status": "status.correct",
    }[operation];
    const actor = await this.access.authorize(req, org, prefix + "vehicles." + permission, true);
    if (operation === "status" || operation === "correct-status") {
      const data = parse(operation === "status" ? statusAction : correction, body);
      const reason = "reason" in data && typeof data.reason === "string" ? data.reason : undefined;
      return this.vehicles.change(org, actor, id, data.revision, { type: "status", status: data.status, reason });
    }
    return this.vehicles.change(org, actor, id, parse(action, body).revision, { type: operation });
  }

  @Get("catalog/categories")
  @Header("Cache-Control", "no-store")
  async categories(@Req() req: AuthRequest, @Param("organizationId") raw: string) {
    const org = parse(uuid, raw);
    await this.access.authorize(req, org, prefix + "catalog.read");
    return this.catalog.categories();
  }

  @Get("catalog/:kind")
  @Header("Cache-Control", "no-store")
  async listCatalog(@Req() req: AuthRequest, @Param("organizationId") raw: string, @Param("kind") kind: string, @Query() query: unknown) {
    const org = parse(uuid, raw);
    await this.access.authorize(req, org, prefix + "catalog.read");
    return this.catalog.list(org, parse(catalogKind, kind), parse(catalogList, query));
  }

  @Post("catalog/starter")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async starter(@Req() req: AuthRequest, @Param("organizationId") raw: string) {
    const org = parse(uuid, raw);
    await this.access.authorize(req, org, prefix + "catalog.manage", true);
    return this.catalog.starter(org);
  }

  @Post("catalog/:kind")
  @Header("Cache-Control", "no-store")
  async createCatalog(@Req() req: AuthRequest, @Param("organizationId") raw: string, @Param("kind") rawKind: string, @Body() body: unknown) {
    const org = parse(uuid, raw);
    await this.access.authorize(req, org, prefix + "catalog.manage", true);
    const kind = parse(catalogKind, rawKind);
    return this.catalog.save(org, kind, parse(catalogInputs[kind], body));
  }

  @Put("catalog/:kind/:id")
  @Header("Cache-Control", "no-store")
  async updateCatalog(@Req() req: AuthRequest, @Param("organizationId") raw: string, @Param("kind") rawKind: string,
    @Param("id") id: string, @Body() body: unknown) {
    const org = parse(uuid, raw);
    await this.access.authorize(req, org, prefix + "catalog.manage", true);
    const kind = parse(catalogKind, rawKind);
    return this.catalog.save(org, kind, parse(catalogInputs[kind], body), parse(uuid, id));
  }

  @Post("catalog/:kind/:id/deactivate")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async deactivateCatalog(@Req() req: AuthRequest, @Param("organizationId") raw: string,
    @Param("kind") kind: string, @Param("id") id: string) {
    const org = parse(uuid, raw);
    await this.access.authorize(req, org, prefix + "catalog.manage", true);
    return this.catalog.deactivate(org, parse(catalogKind, kind), parse(uuid, id));
  }
}

@Controller("public/automotive/vehicles")
@UseFilters(InventoryErrors)
export class PublicInventoryController {
  constructor(
    @Inject(InventoryAccess) private readonly access: InventoryAccess,
    @Inject(Vehicles) private readonly vehicles: Vehicles,
  ) {}

  @Get()
  @Header("Cache-Control", "no-store")
  async list(@Query() raw: unknown) {
    const query = parse(publicList, raw);
    if (!(await this.access.publicOrganization(query.organization))) throw missing();
    return this.vehicles.list(query.organization, query, true);
  }

  @Get("options/brands")
  @Header("Cache-Control", "no-store")
  async brands(@Query() raw: unknown) {
    const { organization } = parse(publicOrg, raw);
    if (!(await this.access.publicOrganization(organization))) throw missing();
    return this.vehicles.publicBrands(organization);
  }

  @Get(":slug")
  @Header("Cache-Control", "no-store")
  async detail(@Param("slug") rawSlug: string, @Query() raw: unknown) {
    const { organization } = parse(publicOrg, raw);
    if (!(await this.access.publicOrganization(organization))) throw missing();
    const result = slug.safeParse(rawSlug);
    if (!result.success) throw missing();
    return this.vehicles.detail(organization, result.data, true);
  }
}
