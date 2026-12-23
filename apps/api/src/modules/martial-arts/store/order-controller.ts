import { StoreSales } from './sales.js';
import { randomUUID } from 'node:crypto';
import { safeEqual } from '@platform/auth-security/security';
import { OrderSubmission, orderSubmission } from './order-submission.js';
import { Body, Controller, ForbiddenException, Get, Header, Inject, Param, Post, Put, Query, Req, UseFilters } from '@nestjs/common';
import { z } from 'zod';
import { requestHeader, type AuthRequest } from '../../../core/auth/auth-request.js';
import { parse } from '../../automotive/inventory/contracts.js';
import { SchoolAccess } from '../content/access.js';
import { uuid } from '../content/contracts.js';
import { SchoolErrors } from '../content/controller.js';
import { catalogQuery } from './catalog.js';
import { OrderReservations } from './order-reservations.js';

const orderQuery = catalogQuery.extend({
  status: z.enum(['new', 'in_progress', 'confirmed', 'awaiting_payment', 'ready', 'completed', 'cancelled']).optional(),
});
const reservationAction = z.strictObject({
  revision: z.number().int().positive(),
  action: z.enum(['confirm', 'cancel', 'expire']),
});

@Controller('admin/martial-arts/:organizationId/store/orders')
@UseFilters(SchoolErrors)
export class AdminStoreOrdersController {
  constructor(
    @Inject(SchoolAccess) private readonly access: SchoolAccess,
    @Inject(OrderReservations) private readonly orders: OrderReservations,
    @Inject(StoreSales) private readonly sales: StoreSales,
  ) {}

  @Get()
  @Header('Cache-Control', 'no-store, private')
  async list(@Req() request: AuthRequest, @Param('organizationId') raw: string, @Query() query: unknown) {
    const organizationId = parse(uuid, raw);
    await this.access.authorize(request, organizationId, 'martial_arts.store.orders.read');
    const { page, search, status } = parse(orderQuery, query);
    return this.orders.list(organizationId, page, search, status);
  }

  @Get('summary')
  @Header('Cache-Control', 'no-store, private')
  async summary(@Req() request: AuthRequest, @Param('organizationId') raw: string) {
    const organizationId = parse(uuid, raw);
    await this.access.authorize(request, organizationId, 'martial_arts.store.orders.read');
    return this.orders.summary(organizationId);
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store, private')
  async detail(@Req() request: AuthRequest, @Param('organizationId') raw: string, @Param('id') id: string) {
    const organizationId = parse(uuid, raw);
    await this.access.authorize(request, organizationId, 'martial_arts.store.orders.read');
    return this.orders.detail(organizationId, parse(uuid, id));
  }

  @Put(':id')
  @Header('Cache-Control', 'no-store, private')
  async update(
    @Req() request: AuthRequest,
    @Param('organizationId') raw: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const organizationId = parse(uuid, raw);
    await this.access.authorize(request, organizationId, 'martial_arts.store.orders.manage', true);
    const value = parse(z.strictObject({
      revision: z.number().int().positive(),
      notes: z.string().trim().max(4000),
      status: z.enum(['in_progress', 'awaiting_payment', 'ready']).optional(),
    }), body);
    return this.orders.update(organizationId, parse(uuid, id), value.revision, value.notes, value.status);
  }

  @Post(':id/pickup')
  @Header('Cache-Control','no-store, private')
  async pickup(@Req() request:AuthRequest,@Param('organizationId') raw:string,@Param('id') id:string,@Body() body:unknown){
    const org=parse(uuid,raw);
    const actor=await this.access.authorize(request,org,'martial_arts.store.orders.manage',true);
    return this.sales.pickup(org,parse(uuid,id),actor,parse(z.strictObject({revision:z.number().int().positive()}),body).revision);
  }

  @Post(':id/complete')
  @Header('Cache-Control', 'no-store, private')
  async complete(
    @Req() request: AuthRequest,
    @Param('organizationId') raw: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const organizationId = parse(uuid, raw);
    const actor = await this.access.authorize(request, organizationId, 'martial_arts.store.orders.manage', true);
    await this.access.authorize(request, organizationId, 'martial_arts.store.sales.manage', true);
    await this.access.authorize(request, organizationId, 'martial_arts.store.payments.record', true);
    const value = parse(z.strictObject({
      revision: z.number().int().positive(),
      awaitPickup:z.boolean().default(false),
      paymentMethod: z.enum(['cash', 'pix', 'debit_card', 'credit_card', 'bank_transfer', 'other']),
    }), body);
    return this.sales.convertPaidOrder(organizationId, parse(uuid, id), actor, value.revision, value.paymentMethod,value.awaitPickup);
  }

  @Post(':id/reservation')
  @Header('Cache-Control', 'no-store, private')
  async reservation(
    @Req() request: AuthRequest,
    @Param('organizationId') raw: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const organizationId = parse(uuid, raw);
    const actor = await this.access.authorize(request, organizationId, 'martial_arts.store.orders.manage', true);
    const { revision, action } = parse(reservationAction, body);
    return this.orders.transition(organizationId, parse(uuid, id), actor, revision, action);
  }
}

@Controller('public/martial-arts/store/orders')
@UseFilters(SchoolErrors)
export class PublicStoreOrdersController {
  constructor(
    @Inject(SchoolAccess) private readonly access: SchoolAccess,
    @Inject(OrderSubmission) private readonly orders: OrderSubmission,
  ) {}

  @Post()
  @Header('Cache-Control', 'no-store')
  async submit(@Req() request: AuthRequest, @Body() body: unknown) {
    const key = process.env.AUTH_BRIDGE_KEY;
    const received = requestHeader(request, 'x-auth-bridge');
    const origin = process.env.MARTIAL_ARTS_APP_ORIGIN ?? 'http://localhost:4322';
    if (!key || !/^[A-Za-z0-9_-]{43}$/.test(key) || !received || !safeEqual(key, received)
      || requestHeader(request, 'origin') !== origin) {
      throw new ForbiddenException('Solicitação não autorizada.');
    }
    const input = parse(orderSubmission, body);
    if (input.honeypot) return { reference: randomUUID() };
    if (!await this.access.isSchool(input.organizationId)) throw new ForbiddenException('Loja indisponível.');
    return this.orders.submit(input);
  }
}
