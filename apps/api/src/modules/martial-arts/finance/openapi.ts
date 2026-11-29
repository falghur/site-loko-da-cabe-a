import {z} from 'zod';
import {familyGroupInput} from './contracts.js';

const root='/admin/martial-arts/{organizationId}/family-groups';
const uuid={type:'string',format:'uuid'};
const json=(schema:object)=>({'application/json':{schema}});
const error={type:'object',required:['erro'],properties:{erro:{type:'string'}}};
const errors={400:{description:'Dados inválidos',content:json(error)},401:{description:'Sessão inválida',content:json(error)},403:{description:'Organização ou permissão rejeitada',content:json(error)},409:{description:'Grupo ausente, alterado ou conflito de associação',content:json(error)},503:{description:'Banco indisponível',content:json(error)}};
const groupInput=z.toJSONSchema(familyGroupInput,{io:'input'});
const member={type:'object',required:['id','fullName','status','primary'],properties:{id:uuid,fullName:{type:'string'},status:{type:'string'},primary:{type:'boolean'}}};
const group={type:'object',required:['id','name','discountEnabled','discountPercent','discountScope','primaryStudentId','minimumEligibleStudents','revision','members'],properties:{id:uuid,name:{type:'string'},discountEnabled:{type:'boolean'},discountPercent:{type:'integer',minimum:0,maximum:100},discountScope:{type:'string',enum:['all_members','additional_members']},primaryStudentId:{anyOf:[uuid,{type:'null'}]},minimumEligibleStudents:{type:'integer'},revision:{type:'integer'},members:{type:'array',items:member}}};
const secured=[{authBridge:[],sharedAdminSession:[]}];
const organization=[{name:'organizationId',in:'path',required:true,schema:uuid}];
const groupId={name:'id',in:'path',required:true,schema:uuid};
const csrf={name:'x-csrf-token',in:'header',required:true,schema:{type:'string'}};
const groupReply={description:'Grupo financeiro familiar',content:json(group)};
const listReply={description:'Página de grupos familiares',content:json({type:'object',required:['items','hasNext','page'],properties:{items:{type:'array',items:group},hasNext:{type:'boolean'},page:{type:'integer'}}})};
export const familyDiscountOpenApi={
 [`${root}`]:{
  get:{security:secured,parameters:[...organization,{name:'page',in:'query',schema:{type:'integer',minimum:1,maximum:10000}}],responses:{200:listReply,...errors}},
  post:{security:secured,parameters:[...organization,csrf],requestBody:{required:true,content:json(groupInput)},responses:{201:groupReply,...errors}},
 },
 [`${root}/{id}`]:{
  put:{security:secured,parameters:[...organization,groupId,csrf],requestBody:{required:true,content:json(groupInput)},responses:{200:groupReply,...errors}},
 },
 [`${root}/{id}/preview`]:{
  get:{security:secured,parameters:[...organization,groupId,{name:'periodStart',in:'query',required:true,schema:{type:'string',format:'date'}}],responses:{200:{description:'Elegibilidade e valores para cobrança futura',content:json({type:'object',required:['eligibleStudents','minimumMet','discountActive','plans'],properties:{eligibleStudents:{type:'integer'},minimumMet:{type:'boolean'},primaryEligible:{type:'boolean'},discountActive:{type:'boolean'},plans:{type:'array',items:{type:'object',properties:{studentName:{type:'string'},priceCents:{type:'string'},discountCents:{type:'string'},payableCents:{type:'string'},discountApplies:{type:'boolean'}}}}}})},...errors}},
 },
};
