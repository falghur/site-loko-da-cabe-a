import { catalogQuery } from './catalog.js';
import { Body, Controller, Get, Header, Inject, Param, Post, Query, Req, UseFilters } from '@nestjs/common';
import type { AuthRequest } from '../../../core/auth/auth-request.js';
import { parse } from '../../automotive/inventory/contracts.js';
import { SchoolAccess } from '../content/access.js';
import { uuid } from '../content/contracts.js';
import { SchoolErrors } from '../content/controller.js';
import { inventoryAdjustment, StoreInventory } from './inventory.js';

@Controller('admin/martial-arts/:organizationId/store/inventory')
@UseFilters(SchoolErrors)
export class AdminStoreInventoryController {
  constructor(
    @Inject(SchoolAccess) private readonly access: SchoolAccess,
    @Inject(StoreInventory) private readonly inventory: StoreInventory,
  ) {}

  @Get()
  @Header('Cache-Control', 'no-store, private')
  async list(@Req() request: AuthRequest, @Param('organizationId') raw: string, @Query() query: unknown) {
    const organizationId = parse(uuid, raw);
    await this.access.authorize(request, organizationId, 'martial_arts.store.inventory.read');
    const { search, page } = parse(catalogQuery, query);
    return this.inventory.list(organizationId, search, page);
  }

  @Get('summary')
  @Header('Cache-Control', 'no-store, private')
  async summary(@Req() request: AuthRequest, @Param('organizationId') raw: string) {
    const organizationId = parse(uuid, raw);
    await this.access.authorize(request, organizationId, 'martial_arts.store.inventory.read');
    return this.inventory.summary(organizationId);
  }

  @Get(':sellableId/movements')
  @Header('Cache-Control', 'no-store, private')
  async history(
    @Req() request: AuthRequest,
    @Param('organizationId') raw: string,
    @Param('sellableId') sellableId: string,
    @Query() query: unknown,
  ) {
    const organizationId = parse(uuid, raw);
    await this.access.authorize(request, organizationId, 'martial_arts.store.inventory.read');
    const { page } = parse(catalogQuery.pick({ page: true }), query);
    return this.inventory.history(organizationId, parse(uuid, sellableId), page);
  }

  @Post(':sellableId/adjustments')
  @Header('Cache-Control', 'no-store, private')
  async adjust(
    @Req() request: AuthRequest,
    @Param('organizationId') rawOrganization: string,
    @Param('sellableId') rawSellable: string,
    @Body() body: unknown,
  ) {
    const organizationId = parse(uuid, rawOrganization);
    const actorId = await this.access.authorize(request, organizationId, 'martial_arts.store.inventory.manage', true);
    return this.inventory.adjust(organizationId, parse(uuid, rawSellable), actorId, parse(inventoryAdjustment, body));
  }
}
