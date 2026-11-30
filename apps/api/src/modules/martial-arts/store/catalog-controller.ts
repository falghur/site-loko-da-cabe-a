import { z } from 'zod';
import { Body, Controller, Get, Header, Inject, NotFoundException, Param, Post, Put, Query, Req, UseFilters } from '@nestjs/common';
import type { AuthRequest } from '../../../core/auth/auth-request.js';
import { parse } from '../../automotive/inventory/contracts.js';
import { SchoolAccess } from '../content/access.js';
import { uuid } from '../content/contracts.js';
import { SchoolErrors } from '../content/controller.js';
import { catalogQuery, categoryInput, categoryUpdate, productInput, productUpdate, productVisibility, sellableInput, sellableUpdate, StoreCatalog } from './catalog.js';

@Controller('admin/martial-arts/:organizationId/store')
@UseFilters(SchoolErrors)
export class AdminStoreCatalogController {
  constructor(
    @Inject(SchoolAccess) private readonly access: SchoolAccess,
    @Inject(StoreCatalog) private readonly catalog: StoreCatalog,
  ) {}

  @Get('disciplines')
  @Header('Cache-Control', 'no-store, private')
  async disciplines(@Req() request: AuthRequest, @Param('organizationId') raw: string) {
    const org = parse(uuid, raw);
    await this.access.authorize(request, org, 'martial_arts.store.products.read');
    return this.catalog.disciplines(org);
  }

  @Get('products/:id/costs')
  @Header('Cache-Control', 'no-store, private')
  async costs(@Req() request: AuthRequest, @Param('organizationId') raw: string, @Param('id') id: string) {
    const org = parse(uuid, raw);
    await this.access.authorize(request, org, 'martial_arts.store.reports.cost');
    return this.catalog.costs(org, parse(uuid, id));
  }

  @Put('products/:id/costs')
  @Header('Cache-Control', 'no-store, private')
  async updateCost(@Req() request: AuthRequest, @Param('organizationId') raw: string, @Param('id') id: string, @Body() body: unknown) {
    const org = parse(uuid, raw);
    await this.access.authorize(request, org, 'martial_arts.store.reports.cost', true);
    await this.access.authorize(request, org, 'martial_arts.store.products.manage', true);
    const { sellableId, costCents, revision } = parse(z.strictObject({
      sellableId: uuid.nullable(),
      costCents: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).nullable(),
      revision: z.number().int().positive(),
    }), body);
    return this.catalog.updateCost(org, parse(uuid, id), sellableId, costCents, revision);
  }

  @Get('settings')
  @Header('Cache-Control', 'no-store, private')
  async readSettings(@Req() request: AuthRequest, @Param('organizationId') raw: string) {
    const organizationId = parse(uuid, raw);
    await this.access.authorize(request, organizationId, 'martial_arts.store.settings.manage');
    return this.catalog.settings(organizationId);
  }

  @Put('settings')
  @Header('Cache-Control', 'no-store, private')
  async settings(@Req() request: AuthRequest, @Param('organizationId') raw: string, @Body() body: unknown) {
    const organizationId = parse(uuid, raw);
    await this.access.authorize(request, organizationId, 'martial_arts.store.settings.manage', true);
    const { enabled, revision } = parse(z.strictObject({ enabled: z.boolean(), revision: z.number().int().nonnegative() }), body);
    return this.catalog.publicSettings(organizationId, enabled, revision);
  }

  @Get('categories')
  @Header('Cache-Control', 'no-store, private')
  async categories(@Req() request: AuthRequest, @Param('organizationId') raw: string) {
    const organizationId = parse(uuid, raw);
    await this.access.authorize(request, organizationId, 'martial_arts.store.products.read');
    return this.catalog.categories(organizationId);
  }

  @Get('products')
  @Header('Cache-Control', 'no-store, private')
  async products(@Req() request: AuthRequest, @Param('organizationId') raw: string, @Query() query: unknown) {
    const organizationId = parse(uuid, raw);
    await this.access.authorize(request, organizationId, 'martial_arts.store.products.read');
    return this.catalog.products(organizationId, parse(catalogQuery, query));
  }

  @Put('products/:productId/visibility')
  @Header('Cache-Control', 'no-store, private')
  async visibility(
    @Req() request: AuthRequest,
    @Param('organizationId') raw: string,
    @Param('productId') productId: string,
    @Body() body: unknown,
  ) {
    const organizationId = parse(uuid, raw);
    await this.access.authorize(request, organizationId, 'martial_arts.store.products.manage', true);
    return this.catalog.visibility(organizationId, parse(uuid, productId), parse(productVisibility, body));
  }

  @Get('products/:productId/sellables')
  @Header('Cache-Control', 'no-store, private')
  async sellables(
    @Req() request: AuthRequest,
    @Param('organizationId') raw: string,
    @Param('productId') productId: string,
  ) {
    const organizationId = parse(uuid, raw);
    await this.access.authorize(request, organizationId, 'martial_arts.store.products.read');
    return this.catalog.sellables(organizationId, parse(uuid, productId));
  }

  @Post('products/:productId/sellables')
  @Header('Cache-Control', 'no-store, private')
  async addSellable(
    @Req() request: AuthRequest,
    @Param('organizationId') raw: string,
    @Param('productId') productId: string,
    @Body() body: unknown,
  ) {
    const organizationId = parse(uuid, raw);
    await this.access.authorize(request, organizationId, 'martial_arts.store.products.manage', true);
    return this.catalog.addSellable(organizationId, parse(uuid, productId), parse(sellableInput, body));
  }

  @Put('products/:productId/sellables/:id')
  @Header('Cache-Control', 'no-store, private')
  async updateSellable(
    @Req() request: AuthRequest,
    @Param('organizationId') raw: string,
    @Param('productId') productId: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const organizationId = parse(uuid, raw);
    await this.access.authorize(request, organizationId, 'martial_arts.store.products.manage', true);
    return this.catalog.updateSellable(organizationId, parse(uuid, productId), parse(uuid, id), parse(sellableUpdate, body));
  }

  @Put('categories/:id')
  @Header('Cache-Control', 'no-store, private')
  async updateCategory(
    @Req() request: AuthRequest,
    @Param('organizationId') raw: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const organizationId = parse(uuid, raw);
    await this.access.authorize(request, organizationId, 'martial_arts.store.categories.manage', true);
    return this.catalog.updateCategory(organizationId, parse(uuid, id), parse(categoryUpdate, body));
  }

  @Put('products/:id')
  @Header('Cache-Control', 'no-store, private')
  async updateProduct(
    @Req() request: AuthRequest,
    @Param('organizationId') raw: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const organizationId = parse(uuid, raw);
    await this.access.authorize(request, organizationId, 'martial_arts.store.products.manage', true);
    return this.catalog.updateProduct(organizationId, parse(uuid, id), parse(productUpdate, body));
  }

  @Post('categories')
  @Header('Cache-Control', 'no-store, private')
  async createCategory(@Req() request: AuthRequest, @Param('organizationId') raw: string, @Body() body: unknown) {
    const organizationId = parse(uuid, raw);
    await this.access.authorize(request, organizationId, 'martial_arts.store.categories.manage', true);
    return this.catalog.createCategory(organizationId, parse(categoryInput, body));
  }

  @Post('products')
  @Header('Cache-Control', 'no-store, private')
  async createProduct(@Req() request: AuthRequest, @Param('organizationId') raw: string, @Body() body: unknown) {
    const organizationId = parse(uuid, raw);
    await this.access.authorize(request, organizationId, 'martial_arts.store.products.manage', true);
    return this.catalog.createProduct(organizationId, parse(productInput, body));
  }
}

@Controller('public/martial-arts/store')
@UseFilters(SchoolErrors)
export class PublicStoreCatalogController {
  constructor(
    @Inject(SchoolAccess) private readonly access: SchoolAccess,
    @Inject(StoreCatalog) private readonly catalog: StoreCatalog,
  ) {}

  @Get('disciplines')
  @Header('Cache-Control', 'no-store')
  async publicDisciplines(@Query('organization') raw: string) {
    const organization = parse(uuid, raw);
    await this.requireSchool(organization);
    return this.catalog.publicDisciplines(organization);
  }

  @Get('categories')
  @Header('Cache-Control', 'no-store')
  async categories(@Query('organization') raw: string) {
    const organization = parse(uuid, raw);
    await this.requireSchool(organization);
    return this.catalog.publicCategories(organization);
  }

  @Get('products')
  @Header('Cache-Control', 'no-store')
  async list(@Query() query: unknown) {
    const input = parse(catalogQuery.extend({ organization: uuid, category: uuid.optional(), discipline: uuid.optional() }), query);
    await this.requireSchool(input.organization);
    return this.catalog.publicProducts(input.organization, input.search, input.page, input.category, undefined, input.discipline);
  }

  @Get('products/:slug')
  @Header('Cache-Control', 'no-store')
  async detail(@Query('organization') raw: string, @Param('slug') slug: string) {
    const organization = parse(uuid, raw);
    await this.requireSchool(organization);
    const { items: [product] } = await this.catalog.publicProducts(
      organization, '', 1, undefined, parse(z.string().max(180).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/), slug),
    );
    if (!product) throw new NotFoundException('Produto indisponível.');
    return product;
  }

  private async requireSchool(organization: string) {
    if (!await this.access.isSchool(organization)) throw new NotFoundException('Loja indisponível.');
  }
}
