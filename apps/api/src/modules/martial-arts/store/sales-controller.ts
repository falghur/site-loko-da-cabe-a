import { Body, Controller, Get, Header, Inject, Param, Post, Query, Req, UseFilters } from '@nestjs/common';
import { z } from 'zod';
import type { AuthRequest } from '../../../core/auth/auth-request.js';
import { parse } from '../../automotive/inventory/contracts.js';
import { SchoolAccess } from '../content/access.js';
import { uuid } from '../content/contracts.js';
import { SchoolErrors } from '../content/controller.js';
import { StoreSales } from './sales.js';

const saleInput = z.strictObject({
  key: z.uuidv4().transform(value => value.toLowerCase()),
  paymentMethod: z.enum(['cash', 'pix', 'debit_card', 'credit_card', 'bank_transfer', 'other']),
  studentId: uuid.optional(),
  guardianId: uuid.optional(),
  paidCents: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).optional(),
  discountReason: z.string().trim().min(1).max(500).optional(),
  items: z.array(z.strictObject({
    id: uuid,
    quantity: z.number().int().min(1).max(10000),
    discountCents: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).default(0),
  })).min(1).max(50),
}).refine(value => new Set(value.items.map(item => item.id)).size === value.items.length, {
  path: ['items'],
  message: 'Agrupe as quantidades de um mesmo item.',
});

@Controller('admin/martial-arts/:organizationId/store/sales')
@UseFilters(SchoolErrors)
export class AdminStoreSalesController {
  constructor(
    @Inject(SchoolAccess) private readonly access: SchoolAccess,
    @Inject(StoreSales) private readonly sales: StoreSales,
  ) {}

  @Get()
  @Header('Cache-Control', 'no-store, private')
  async list(@Req() request: AuthRequest, @Param('organizationId') raw: string, @Query('page') rawPage: unknown, @Query('studentId') student:unknown) {
    const org = parse(uuid, raw);
    await this.access.authorize(request, org, 'martial_arts.store.sales.read');
    const page = parse(z.coerce.number().int().min(1).max(10000).default(1), rawPage);
    return this.sales.list(org, page,parse(z.uuid().optional(),student));
  }

  @Get('summary')
  @Header('Cache-Control', 'no-store, private')
  async summary(@Req() request: AuthRequest, @Param('organizationId') raw: string) {
    const org = parse(uuid, raw);
    await this.access.authorize(request, org, 'martial_arts.store.sales.read');
    return this.sales.summary(org);
  }

  @Get('margin')
  @Header('Cache-Control', 'no-store, private')
  async margin(@Req() request: AuthRequest, @Param('organizationId') raw: string, @Query() query: unknown) {
    const org = parse(uuid, raw);
    await this.access.authorize(request, org, 'martial_arts.store.sales.read');
    await this.access.authorize(request, org, 'martial_arts.store.reports.cost');
    const { from, to } = parse(z.strictObject({ from: z.iso.date(), to: z.iso.date() })
      .refine(value => value.from <= value.to && value.from >= '0001-01-01', {
        message: 'Informe um período válido.',
      }), query);
    return this.sales.margin(org, from, to);
  }

  @Get('best-sellers')
  @Header('Cache-Control', 'no-store, private')
  async bestSellers(@Req() request: AuthRequest, @Param('organizationId') raw: string, @Query() query: unknown) {
    const org = parse(uuid, raw);
    await this.access.authorize(request, org, 'martial_arts.store.sales.read');
    const { from, to, category } = parse(z.strictObject({
      from: z.iso.date(), to: z.iso.date(), category: uuid.optional(),
    }).refine(value => value.from <= value.to && value.from >= '0001-01-01', {
      message: 'Informe um período válido.',
    }), query);
    return this.sales.bestSellers(org, from, to, category);
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store, private')
  async detail(@Req() request: AuthRequest, @Param('organizationId') raw: string, @Param('id') id: string) {
    const org = parse(uuid, raw);
    await this.access.authorize(request, org, 'martial_arts.store.sales.read');
    return this.sales.detail(org, parse(uuid, id));
  }

  @Post(':id/reversal')
  @Header('Cache-Control', 'no-store, private')
  async reverse(@Req() request: AuthRequest, @Param('organizationId') raw: string, @Param('id') id: string, @Body() body: unknown) {
    const org = parse(uuid, raw);
    const actor = await this.access.authorize(request, org, 'martial_arts.store.financial.correct', true);
    const { reason } = parse(z.strictObject({ reason: z.string().trim().min(1).max(500) }), body);
    return this.sales.reverse(org, parse(uuid, id), actor, reason);
  }

  @Post()
  @Header('Cache-Control', 'no-store, private')
  async create(@Req() request: AuthRequest, @Param('organizationId') raw: string, @Body() body: unknown) {
    const org = parse(uuid, raw);
    const actor = await this.access.authorize(request, org, 'martial_arts.store.sales.manage', true);
    await this.access.authorize(request, org, 'martial_arts.store.payments.record', true);
    const input = parse(saleInput, body);
    const discounted = input.items.some(item => item.discountCents > 0);
    if (discounted) {
      await this.access.authorize(request, org, 'martial_arts.store.discounts.apply', true);
      parse(z.string().trim().min(1).max(500), input.discountReason);
    }
    if (input.studentId) {
      await this.access.authorize(request, org, 'martial_arts.charges.manage', true);
    }
    if (input.guardianId) {
      await this.access.authorize(request, org, 'martial_arts.guardians.read', true);
    }
    return this.sales.counterSale(org, actor, input.key, input.paymentMethod, input.items, input.studentId, input.paidCents, discounted ? input.discountReason : undefined, input.guardianId);
  }
}
