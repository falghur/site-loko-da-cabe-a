import {Body,Controller,Get,Header,Inject,Param,Post,Put,Query,Req,UseFilters} from '@nestjs/common';import {z} from 'zod';import type {AuthRequest} from '../../../core/auth/auth-request.js';import {parse} from '../../automotive/inventory/contracts.js';import {SchoolAccess} from '../content/access.js';import {uuid} from '../content/contracts.js';import {SchoolErrors} from '../content/controller.js';import {Finance} from './service.js';import {batchInput,expenseInput,cashPeriod,planInput,planQuery,planLifecycleInput,assignmentInput,chargeInput,chargeCorrectionInput,generateInput,paymentInput,reversalInput,familyGroupInput,familyPreviewInput} from './contracts.js';import {FamilyDiscounts} from './family-discounts.js';
const page=z.strictObject({page:z.coerce.number().int().min(1).max(10000).default(1),studentId:uuid.optional()});const chargeFilters=page.extend({plan:z.string().trim().max(120).optional(),modality:z.string().trim().max(150).optional(),payers:z.literal('yes').optional(),search:z.string().trim().max(100).default(''),status:z.enum(['all','open','partial','paid','cancelled']).default('all'),kind:z.enum(['recurring','enrollment','exam','store','other']).optional(),period:z.iso.date().optional(),dueDate:z.iso.date().optional(),overdue:z.enum(['yes','no']).optional()});const dates=z.strictObject({kind:chargeFilters.shape.kind,from:z.iso.date(),to:z.iso.date(),asOf:z.iso.date()}).refine(v=>v.from<=v.to);
@Controller('admin/martial-arts/:organizationId') @UseFilters(SchoolErrors) export class FinanceController {
 constructor(@Inject(SchoolAccess) private readonly access:SchoolAccess,@Inject(Finance) private readonly finance:Finance,@Inject(FamilyDiscounts) private readonly families:FamilyDiscounts){}
 private async familyRead(r:AuthRequest,o:string){await this.access.authorize(r,o,'martial_arts.charges.read');await this.access.authorize(r,o,'martial_arts.students.read');}
 private async familyManage(r:AuthRequest,o:string){const actor=await this.access.authorize(r,o,'martial_arts.charges.manage',true);await this.access.authorize(r,o,'martial_arts.students.manage',true);return actor;}
 @Get('family-groups') @Header('Cache-Control','no-store, private') async familyGroups(@Req() r:AuthRequest,@Param('organizationId') raw:string,@Query() q:unknown){const o=parse(uuid,raw);await this.familyRead(r,o);return this.families.list(o,parse(page,q).page);}
 @Post('family-groups') @Header('Cache-Control','no-store, private') async createFamilyGroup(@Req() r:AuthRequest,@Param('organizationId') raw:string,@Body() b:unknown){const o=parse(uuid,raw),a=await this.familyManage(r,o);return this.families.save(o,null,a,parse(familyGroupInput,b));}
 @Put('family-groups/:id') @Header('Cache-Control','no-store, private') async updateFamilyGroup(@Req() r:AuthRequest,@Param('organizationId') raw:string,@Param('id') id:string,@Body() b:unknown){const o=parse(uuid,raw),a=await this.familyManage(r,o);return this.families.save(o,parse(uuid,id),a,parse(familyGroupInput,b));}
 @Get('family-groups/:id/preview') @Header('Cache-Control','no-store, private') async familyPreview(@Req() r:AuthRequest,@Param('organizationId') raw:string,@Param('id') id:string,@Query() q:unknown){const o=parse(uuid,raw);await this.familyRead(r,o);const v=parse(familyPreviewInput,q);return this.families.preview(o,parse(uuid,id),v.periodStart);}
 @Get('plans') @Header('Cache-Control','no-store, private') async plans(@Req() r:AuthRequest,@Param('organizationId') raw:string,@Query() q:unknown){const o=parse(uuid,raw);await this.access.authorize(r,o,'martial_arts.plans.read');return this.finance.plans(o,parse(planQuery,q));}
 @Post('plans') @Header('Cache-Control','no-store, private') async plan(@Req() r:AuthRequest,@Param('organizationId') raw:string,@Body() b:unknown){const o=parse(uuid,raw),a=await this.access.authorize(r,o,'martial_arts.plans.manage',true);return this.finance.savePlan(o,null,a,parse(planInput,b));}
 @Put('plans/:id')
 @Header('Cache-Control','no-store, private')
 async updatePlan(@Req() request:AuthRequest,@Param('organizationId') raw:string,@Param('id') rawId:string,@Body() body:unknown){
  const org=parse(uuid,raw);
  const id=parse(uuid,rawId);
  const actor=await this.access.authorize(request,org,'martial_arts.plans.manage',true);
  const input=parse(z.union([planInput,planLifecycleInput]),body);
  return 'action' in input ? this.finance.changePlanLifecycle(org,id,actor,input) : this.finance.savePlan(org,id,actor,input);
 }
 @Get('student-plans') @Header('Cache-Control','no-store, private') async assignments(@Req() r:AuthRequest,@Param('organizationId') raw:string,@Query() q:unknown){const o=parse(uuid,raw);await this.access.authorize(r,o,'martial_arts.plans.read');const v=parse(page,q);return this.finance.assignments(o,v.page,v.studentId??null);}
 @Post('student-plans') @Header('Cache-Control','no-store, private') async assign(@Req() r:AuthRequest,@Param('organizationId') raw:string,@Body() b:unknown){const o=parse(uuid,raw),a=await this.access.authorize(r,o,'martial_arts.plans.manage',true);return this.finance.assign(o,a,parse(assignmentInput,b));}
 @Get('charges') @Header('Cache-Control','no-store, private') async charges(@Req() r:AuthRequest,@Param('organizationId') raw:string,@Query() q:unknown){const o=parse(uuid,raw);await this.access.authorize(r,o,'martial_arts.charges.read');const v=parse(chargeFilters,q);if(v.plan||v.modality)await this.access.authorize(r,o,'martial_arts.plans.read');if(v.payers)await this.access.authorize(r,o,"martial_arts.guardians.read");return this.finance.charges(o,v.page,v.studentId??null,v.search,v.status,v);}
 @Get('charges/:id') @Header('Cache-Control','no-store, private') async chargeDetail(@Req() r:AuthRequest,@Param('organizationId') raw:string,@Param('id') id:string){const o=parse(uuid,raw);await this.access.authorize(r,o,'martial_arts.charges.read');await this.access.authorize(r,o,'martial_arts.payments.read');return this.finance.chargeDetail(o,parse(uuid,id));}
 @Post('charges') @Header('Cache-Control','no-store, private') async issue(@Req() r:AuthRequest,@Param('organizationId') raw:string,@Body() b:unknown){const o=parse(uuid,raw),a=await this.access.authorize(r,o,'martial_arts.charges.manage',true);return this.finance.issue(o,a,parse(chargeInput,b));}
 @Post('charges/generate') @Header('Cache-Control','no-store, private') async generate(@Req() r:AuthRequest,@Param('organizationId') raw:string,@Body() b:unknown){const o=parse(uuid,raw),a=await this.access.authorize(r,o,'martial_arts.charges.manage',true);return this.finance.generate(o,a,parse(generateInput,b));}
 @Put('charges/:id')
 @Header('Cache-Control','no-store, private')
 async correctCharge(@Req() request:AuthRequest,@Param('organizationId') raw:string,@Param('id') id:string,@Body() body:unknown){
  const org=parse(uuid,raw);
  const actor=await this.access.authorize(request,org,'martial_arts.charges.manage',true);
  return this.finance.correctCharge(org,parse(uuid,id),actor,parse(chargeCorrectionInput,body));
 }
 @Put('charges/:id/cancel') @Header('Cache-Control','no-store, private') async cancel(@Req() r:AuthRequest,@Param('organizationId') raw:string,@Param('id') id:string,@Body() b:unknown){const o=parse(uuid,raw),a=await this.access.authorize(r,o,'martial_arts.charges.manage',true);return this.finance.cancel(o,parse(uuid,id),a,parse(reversalInput,b));}
 @Post('payment-batches') @Header('Cache-Control','no-store, private')
 async batch(@Req() r:AuthRequest,@Param('organizationId') raw:string,@Body() body:unknown){
   const o=parse(uuid,raw),actor=await this.access.authorize(r,o,'martial_arts.payments.manage',true);
   await this.access.authorize(r,o,'martial_arts.charges.read');
   const v=parse(batchInput,body);
   if(v.payer)await this.access.authorize(r,o,'martial_arts.guardians.read');
   return this.finance.batch(o,actor,v);
 }
 @Post('expenses') @Header('Cache-Control','no-store, private')
 async expense(@Req() r:AuthRequest,@Param('organizationId') raw:string,@Body() body:unknown){
   const o=parse(uuid,raw),actor=await this.access.authorize(r,o,'martial_arts.payments.manage',true);
   await this.access.authorize(r,o,'martial_arts.reports.read');
   return this.finance.expense(o,actor,parse(expenseInput,body));
 }
 @Get('cash-summary') @Header('Cache-Control','no-store, private')
 async cash(@Req() r:AuthRequest,@Param('organizationId') raw:string,@Query() query:unknown){
   const o=parse(uuid,raw);
   await this.access.authorize(r,o,'martial_arts.reports.read');
   await this.access.authorize(r,o,'martial_arts.payments.read');
   return this.finance.cash(o,parse(cashPeriod,query),(await this.access.notificationPermissions(r,o)).includes("martial_arts.store.sales.read"));
 }
 @Post('charges/:id/payments') @Header('Cache-Control','no-store, private') async pay(@Req() r:AuthRequest,@Param('organizationId') raw:string,@Param('id') id:string,@Body() b:unknown){const o=parse(uuid,raw),a=await this.access.authorize(r,o,'martial_arts.payments.manage',true);return this.finance.pay(o,parse(uuid,id),a,parse(paymentInput,b));}
 @Put('payments/:id/reverse') @Header('Cache-Control','no-store, private') async reverse(@Req() r:AuthRequest,@Param('organizationId') raw:string,@Param('id') id:string,@Body() b:unknown){const o=parse(uuid,raw),payment=parse(uuid,id),kind=await this.finance.paymentKind(o,payment),permission=kind==='store'?'martial_arts.store.financial.correct':'martial_arts.payments.manage',a=await this.access.authorize(r,o,permission,true);return this.finance.reverse(o,payment,a,parse(reversalInput,b));}
 @Get('financial-report') @Header('Cache-Control','no-store, private') async report(@Req() r:AuthRequest,@Param('organizationId') raw:string,@Query() q:unknown){const o=parse(uuid,raw);await this.access.authorize(r,o,'martial_arts.reports.read');const v=parse(dates,q);return this.finance.report(o,v.from,v.to,v.asOf,v.kind,(await this.access.notificationPermissions(r,o)).includes("martial_arts.store.sales.read"));}
}
