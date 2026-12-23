import {BadRequestException,ConflictException,Inject,Injectable} from "@nestjs/common";
import {createHmac} from "node:crypto";
import {authSecret} from "../../../core/auth/auth.service.js";
import type {Vehicles} from "../inventory/vehicles.js";
import {sql} from "@platform/database";
import {z} from "zod";
import {DatabaseService} from "../../../core/database/database.service.js";
import {missing} from "../inventory/sql.js";
import {parse} from "../inventory/contracts.js";
import {lockRadar} from "../radar/persistence.js";

type Db=DatabaseService["connections"]["automotive"]["db"];
export type Tx=Parameters<Parameters<Db["transaction"]>[0]>[0];
const short=z.string().trim().max(180), note=z.string().trim().max(2400), day=z.iso.date().or(z.literal(""));
const state=z.enum(["Não verificado","Confirmado","Não disponível","Consultar equipe"]);
const showroom=z.strictObject({
 location:z.enum(["unknown","here","away","coming"]), permission:z.enum(["ask","yes","no"]),
 entered:day.optional(),arrival:day,internal:short,publicNote:note,manual:state,key:state,maintenance:state,condition:state,inspection:state,report:state,warranty:state,
 preparation:z.enum(["","Aguardando chegada","Recebido","Em revisão","Em reparo","Em higienização","Preparação documental","Aguardando fotografias","Pronto para exposição"]),
 owner:short,deadline:day,pending:note,photoGroups:z.record(z.uuid(),z.enum(["Exterior","Interior","Detalhes"])).optional()
});
const title=short.min(1),rank=z.number().int().min(0).max(9999),slug=z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).max(120);
const amount=z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const optionalId=z.uuid().or(z.literal(""));
const editorial=z.strictObject({title,category:title,description:note.min(1),body:z.string().trim().max(16000),cover:slug.or(z.literal("")),vehicles:z.array(slug).max(20),state:z.enum(["Rascunho","Publicado","Arquivado"]),authorized:z.boolean()});
const schemas={
 profile:z.strictObject({radar:z.array(z.uuid()).max(30),appointments:z.array(z.uuid()).max(30).default([])}),
 guide:editorial,
 delivery:editorial.extend({saleSlug:slug,day,video:optionalId}),
 expense:z.strictObject({category:z.enum(["Aquisição","Transporte","Revisão","Reparo","Higienização","Documentação","Preparação","Outros"]),day:z.iso.date(),value:amount.positive(),description:title,reason:short}),
 trade:z.never(),
 review:z.strictObject({description:title,body:short,inside:short,tires:short,mechanics:short,features:short,papers:short,pending:short,reason:note.min(1),cost:amount.nullable(),value:amount.nullable(),acquired:z.boolean()}),
 offer:z.strictObject({price:amount.positive(),terms:note.min(1),expires:z.iso.date(),state:z.enum(["Rascunho","Finalizada","Revogada"]),useTrade:z.boolean(),discount:short}),
 sale:z.strictObject({price:amount.positive(),day:z.iso.date(),delivery:z.enum(["Pendente","Entregue"]),payment:z.enum(["Não informado","Parcial","Recebido"]),notes:note,offer:optionalId,trade:z.boolean(),confirmed:z.literal(true),stockRevision:z.number().int().positive(),reason:short}),
 deal:z.strictObject({title,seller:z.uuid(),stage:z.enum(["Novo interessado","Primeiro contato","Em negociação","Visita agendada","Proposta apresentada","Encerrada sem venda"]),next:day,notes:note}),
 task:z.strictObject({title,seller:z.uuid(),due:z.iso.date(),priority:z.enum(["Normal","Alta","Baixa"]),status:z.enum(["Aberta","Concluída"]),notes:note}),
 showroom,
 settings:z.strictObject({days:z.number().int().min(0).max(365),trade:z.boolean()}),
 collection:z.strictObject({title,description:note,rank,published:z.boolean(),category:z.enum(["","car","motorcycle","other"]),transmission:z.enum(["","manual","automatic","cvt","other"]),vehicles:z.array(slug).max(60),cover:slug.or(z.literal(""))})
};
export const kindSchema=z.enum(Object.keys(schemas) as [keyof typeof schemas,...Array<keyof typeof schemas>]);
export type Kind=z.infer<typeof kindSchema>;
export const permissions:Record<Kind,string>={profile:"deals.manage",guide:"editorial.manage",delivery:"editorial.manage",expense:"costs.manage",trade:"trade.manage",review:"trade.manage",offer:"offers.manage",sale:"sales.manage",deal:"deals.manage",task:"deals.manage",showroom:"vehicles.update",settings:"editorial.manage",collection:"editorial.manage"};
const command=z.strictObject({id:z.uuid(),revision:z.number().int().nonnegative(),vehicle:z.uuid().nullable(),parent:z.uuid().nullable(),payload:z.unknown()});
type Row=Record<string,unknown>&{id:string;revision:number;vehicle:string|null;parent:string|null;payload:Record<string,unknown>};
export const projection=sql`id,revision,vehicle_id AS vehicle,parent_id AS parent,payload,recorded_at AS time,actor`;
export async function current(tx:Tx,org:string,kind:string,id:string){
 const {rows:[row]}=await tx.execute<Row>(sql`SELECT ${projection} FROM platform.commercial_records WHERE organization_id=${org} AND kind=${kind} AND id=${id} ORDER BY revision DESC LIMIT 1`);
 return row;
}
export async function append(tx:Tx,org:string,kind:string,actor:string|null,c:z.infer<typeof command>){
 await tx.execute(sql`INSERT INTO platform.commercial_records(organization_id,kind,id,revision,vehicle_id,parent_id,actor,payload)
 VALUES(${org},${kind},${c.id},${c.revision+1},${c.vehicle},${c.parent},${actor},${JSON.stringify(c.payload)}::jsonb)`);
}
export const showroomJoin=sql`LEFT JOIN platform.commercial_current room ON room.organization_id=v.organization_id AND room.kind='showroom' AND room.id=v.id
 LEFT JOIN platform.commercial_current change ON change.organization_id=v.organization_id AND change.kind='price' AND change.id=v.id`;
export const visitReady=sql`(v.commercial_status<>'sold' AND room.payload->>'location'='here' AND room.payload->>'permission'='yes')`;
export const reduction=sql`(v.commercial_status='available' AND change.payload->>'published'='true' AND v.price_cents=(change.payload->>'next')::bigint AND (change.payload->>'previous')::bigint>v.price_cents)`;
export const publicRoom=sql`CASE WHEN v.commercial_status='sold' THEN 'Vendido'
 WHEN ${visitReady} THEN CASE WHEN v.commercial_status='reserved' THEN 'Reservado · apresentação liberada' ELSE 'Disponível na loja' END
 WHEN room.payload->>'location'='coming' THEN 'Em breve na loja'
 WHEN coalesce(room.payload->>'location','unknown')='unknown' THEN 'Localização a confirmar'
 WHEN room.payload->>'permission'='no' THEN 'Apresentação indisponível' ELSE 'Visita sob consulta' END AS visit,
 CASE WHEN ${reduction} THEN jsonb_build_object('previous',(change.payload->>'previous')::bigint,'date',change.recorded_at) END AS reduction`;
export const collectionMatch=sql`(jsonb_array_length(col.payload->'vehicles')=0 OR (col.payload->'vehicles') ? v.slug)
 AND (col.payload->>'category'='' OR col.payload->>'category'=v.category_key)
 AND (col.payload->>'transmission'='' OR col.payload->>'transmission'=v.transmission)`;
@Injectable()
export class CommercialRecords{
 constructor(@Inject(DatabaseService) private readonly database:DatabaseService){}
 get db(){return this.database.connections.automotive.db}
 async costs(org:string,id:string){
   const {rows:[v]}=await this.db.execute(sql`SELECT
      sum((exp.payload->>'value')::bigint) FILTER(WHERE exp.payload->>'category'='Aquisição')::text AS acquisition,
      coalesce(sum((exp.payload->>'value')::bigint) FILTER(WHERE exp.payload->>'category'<>'Aquisição'),0)::text AS expenses,
      CASE WHEN v.commercial_status='sold' AND sale.payload->>'voided' IS NULL THEN sale.payload->>'price' END AS price
    FROM platform.vehicles v
    LEFT JOIN platform.commercial_current exp ON exp.organization_id=v.organization_id AND exp.vehicle_id=v.id AND exp.kind='expense'
    LEFT JOIN platform.commercial_current sale ON sale.organization_id=v.organization_id AND sale.id=v.id AND sale.kind='sale'
    WHERE v.organization_id=${org} AND v.id=${id} GROUP BY v.id,v.commercial_status,sale.payload`);
   if(!v)throw missing();
   return v;
 }
 async indicators(org:string,category:string,status:string,from:string,to:string,leads:boolean){
   const {rows:[data]}=await this.db.execute(sql`WITH stock AS (
    SELECT v.id,v.stock_code,v.commercial_status AS state, v.publication_status AS publication,
      v.published_at,room.payload->>'location' AS location,room.payload->>'preparation' AS preparation,
      ${visitReady} AS ready, v.price_cents, nullif(room.payload->>'entered','')::date AS entered,
      coalesce((sale.payload->>'day')::date,(v.sold_at AT TIME ZONE 'America/Sao_Paulo')::date) AS sold
    FROM platform.vehicles v ${showroomJoin}
    LEFT JOIN platform.commercial_current sale ON sale.organization_id=v.organization_id AND sale.kind='sale' AND sale.id=v.id AND sale.payload->>'voided' IS NULL
    WHERE v.organization_id=${org} AND v.archived_at IS NULL AND (${category}='' OR v.category_key=${category}) AND (${status}='' OR v.commercial_status=${status})
   ) SELECT count(*) FILTER(WHERE location='here')::int AS present,
    count(*) FILTER(WHERE ready)::int AS ready,count(*) FILTER(WHERE location='coming')::int AS coming,
    count(*) FILTER(WHERE preparation NOT IN ('','Pronto para exposição'))::int AS preparing,
    count(*) FILTER(WHERE publication<>'published' AND state<>'sold')::int AS pending,
    count(*) FILTER(WHERE sold BETWEEN ${from}::date AND ${to}::date AND state='sold')::int AS sales,
    round(avg(sold-entered) FILTER(WHERE sold BETWEEN ${from}::date AND ${to}::date AND state='sold' AND entered<=sold))::int AS average,
    coalesce(sum(price_cents) FILTER(WHERE state='available' AND publication='published'),0)::text AS advertised,
    (SELECT coalesce(jsonb_agg(jsonb_build_object('code',s.stock_code,'days',current_date-s.entered,
      'published',CASE WHEN publication='published' THEN current_date-published_at::date END,'leads',
      ${leads?sql`(SELECT count(*) FROM platform.automotive_leads l WHERE l.organization_id=${org} AND coalesce(l.vehicle_id,l.related_vehicle_id)=s.id)`:sql`NULL`})),'[]') FROM
      (SELECT * FROM stock WHERE state<>'sold' ORDER BY entered NULLS LAST,stock_code LIMIT 10) s) AS oldest
    FROM stock`);
   return data;
 }
 async team(org:string){
  return (await this.database.connections.core.db.execute(sql`SELECT u.id,u.name FROM platform.users u JOIN platform.memberships m ON m.user_id=u.id
   JOIN platform.role_permissions p ON p.role_key=m.role_key AND p.permission_key='automotive.deals.manage'
   WHERE m.organization_id=${org} AND m.is_active AND u.is_active AND EXISTS(SELECT 1 FROM platform.role_permissions rp WHERE rp.role_key=m.role_key AND rp.permission_key='automotive.leads.read')
   ORDER BY u.name,u.id LIMIT 200`)).rows;
 }
 async profile(org:string,id:string,actor:string,permissions:readonly string[]){
   const {rows:[lead]}=await this.db.execute(sql`SELECT name,source,created_at AS time,
    (SELECT coalesce(jsonb_agg(d.id),'[]') FROM (SELECT x.id FROM platform.automotive_leads x WHERE x.organization_id=l.organization_id
      AND x.id<>l.id AND (x.phone=l.phone OR x.email=l.email) ORDER BY x.created_at DESC LIMIT 10) d) AS possible,
    (SELECT coalesce(jsonb_agg(jsonb_build_object('time',a.requested_at,'status',a.status) ORDER BY a.requested_at DESC),'[]') FROM platform.visit_appointments a WHERE a.organization_id=l.organization_id AND a.lead_id=l.id) AS visits
    FROM platform.automotive_leads l WHERE organization_id=${org} AND id=${id}`);
   if(!lead)throw missing();
   const manager=permissions.includes("automotive.sales.manage");
   const radar=await this.db.execute(sql`SELECT i.id,i.created_at AS time,i.criteria->>'category' AS category,
     coalesce((p.payload->'radar') ? i.id::text,false) AS linked,
     CASE WHEN (p.payload->'radar') ? i.id::text THEN i.preferences END AS preferences
     FROM platform.automotive_leads l JOIN platform.vehicle_radar_interests i ON i.organization_id=l.organization_id AND i.phone=l.phone
     LEFT JOIN platform.commercial_current p ON p.organization_id=l.organization_id AND p.kind='profile' AND p.id=l.id
     WHERE l.organization_id=${org} AND l.id=${id} AND i.state='active' AND i.opted_out_at IS NULL
     AND (i.expires_at IS NULL OR i.expires_at>now()) ORDER BY linked DESC,i.created_at DESC LIMIT 30`);
   const history=await this.db.execute(sql`SELECT r.kind,r.recorded_at AS time,r.revision,
     CASE r.kind WHEN 'deal' THEN r.payload->>'stage' WHEN 'task' THEN r.payload->>'status'
       WHEN 'offer' THEN r.payload->>'state' END AS status
     FROM platform.commercial_records r
     LEFT JOIN platform.commercial_current d ON d.organization_id=r.organization_id AND d.kind='deal' AND d.id=r.parent_id
     WHERE r.organization_id=${org} AND (
       (r.kind='deal' AND r.parent_id=${id} AND (${manager} OR r.payload->>'seller'=${actor}))
       OR (r.kind IN ('task','offer','sale') AND d.parent_id=${id} AND (${manager} OR r.payload->>'seller'=${actor})
        AND (r.kind='task' OR (r.kind='offer' AND ${permissions.includes("automotive.offers.manage")}) OR (r.kind='sale' AND ${manager})))
       OR (r.kind IN ('trade','review') AND r.id=${id} AND ${permissions.includes("automotive.trade.manage")})
     ) ORDER BY r.recorded_at DESC LIMIT 100`);
   const appointments=await this.db.execute(sql`SELECT a.id,a.requested_at AS time,a.status,
     coalesce((p.payload->'appointments') ? a.id::text,false) AS linked
     FROM platform.automotive_leads l JOIN platform.visit_appointments a
      ON a.organization_id=l.organization_id AND a.phone=l.phone AND a.lead_id IS NULL
     LEFT JOIN platform.commercial_current p ON p.organization_id=l.organization_id AND p.kind='profile' AND p.id=l.id
     WHERE l.organization_id=${org} AND l.id=${id} ORDER BY linked DESC,a.requested_at DESC LIMIT 30`);
   return {...lead,appointments:appointments.rows,radar:radar.rows,history:history.rows};
 }
 async list(org:string,kind:Kind,id?:string,page=1,parent?:string,seller?:string){
   const data=await this.db.execute(sql`SELECT ${projection} FROM ${id?sql`platform.commercial_records`:sql`platform.commercial_current`}
    WHERE organization_id=${org} AND kind=${kind} ${id?sql`AND id=${id}`:sql``}
    ${parent?sql`AND parent_id=${parent}`:sql``}
    ${seller?sql`AND payload->>'seller'=${seller}`:sql``}
    ORDER BY recorded_at DESC,id LIMIT 51 OFFSET ${(page-1)*50}`);
   return {items:data.rows.slice(0,50),more:data.rows.length>50};
 }
 async editorial(org:string,kind:"guide"|"delivery",page:number,slug?:string,id?:string){
  const {rows}=await this.db.execute(sql`SELECT e.id,e.payload->>'title' AS title,e.payload->>'category' AS category,e.payload->>'description' AS description,
    ${id?sql`e.payload->>'body'`:sql`''`} AS body,e.payload->>'day' AS day,
    CASE WHEN tv.id IS NOT NULL THEN tv.id END AS video,
    (SELECT coalesce(jsonb_agg(jsonb_build_object('slug',v.slug,'label',concat_ws(' ',b.name,m.name,v.model_year),'src',c.src,'alt',c.alt,
      'cover',v.slug=e.payload->>'cover') ORDER BY v.slug),'[]') FROM platform.vehicles v
     JOIN platform.vehicle_verified_covers c ON c.organization_id=v.organization_id AND c.vehicle_id=v.id AND c.id=v.cover_id
     LEFT JOIN platform.vehicle_brands b ON b.organization_id=v.organization_id AND b.id=v.brand_id
     LEFT JOIN platform.vehicle_models m ON m.organization_id=v.organization_id AND m.id=v.model_id
     WHERE v.organization_id=e.organization_id AND v.publication_status='published' AND v.archived_at IS NULL
     AND (v.slug=e.payload->>'cover' OR v.slug=e.payload->>'saleSlug' OR (e.payload->'vehicles') ? v.slug)) AS links
   FROM platform.commercial_current e LEFT JOIN platform.automotive_testimonials tv ON tv.organization_id=e.organization_id AND tv.id::text=e.payload->>'video' AND tv.published AND tv.publication_authorized
   WHERE e.organization_id=${org} AND e.kind=${kind} AND e.payload->>'state'='Publicado' AND e.payload->>'authorized'='true'
   AND (${id??null}::uuid IS NULL OR e.id=${id??null}) AND (${slug??""}='' OR e.payload->>'saleSlug'=${slug??""})
   AND (e.kind='guide' OR EXISTS(SELECT 1 FROM platform.commercial_current s JOIN platform.vehicles v ON v.id=s.id AND v.organization_id=s.organization_id
     WHERE s.organization_id=e.organization_id AND s.kind='sale' AND v.slug=e.payload->>'saleSlug' AND s.payload->>'delivery'='Entregue'
     AND e.payload->>'saleVersion'=coalesce(s.payload->>'saleVersion','1') AND e.payload->>'soldVehicle'=v.id::text
     AND v.commercial_status='sold' AND v.publication_status='published' AND v.archived_at IS NULL AND s.payload->>'voided' IS NULL))
   ORDER BY e.recorded_at DESC,e.id LIMIT 13 OFFSET ${(page-1)*12}`);
   return {items:rows.slice(0,12),more:rows.length>12};
 }
 async publicContent(org:string){
  const {rows}=await this.db.execute(sql`SELECT kind,id,payload - 'cover' || jsonb_build_object('cover',coalesce((SELECT v.slug FROM platform.vehicles v JOIN platform.vehicle_verified_covers c ON c.organization_id=v.organization_id AND c.vehicle_id=v.id AND c.id=v.cover_id WHERE v.organization_id=col.organization_id AND v.slug=col.payload->>'cover' AND v.publication_status='published' AND v.archived_at IS NULL),'')) AS payload FROM platform.commercial_current col WHERE organization_id=${org}
  AND (kind='settings' OR (kind='collection' AND payload->>'published'='true' AND EXISTS(
   SELECT 1 FROM platform.vehicles v WHERE v.organization_id=col.organization_id AND v.publication_status='published'
   AND v.archived_at IS NULL AND v.cover_id IS NOT NULL AND ${collectionMatch})))
  ORDER BY (payload->>'rank')::int NULLS FIRST,id LIMIT 51`);
  return {trade:rows.some(r=>r.kind==="settings"&&(r.payload as {trade:boolean}).trade),collections:rows.filter(r=>r.kind==="collection").map(r=>{
    const {title,description,cover}=r.payload as z.infer<typeof schemas.collection>;
    return {id:r.id,title,description,cover};
  })};
 }
 private token(org:string,id:string,revision:number){
    return createHmac("sha256",authSecret()).update("guara-offer:"+org+":"+id+":"+revision).digest("base64url");
 }
 async offer(org:string,id:string,token?:string,seller?:string){
    const {rows:[r]}=await this.db.execute<Row>(sql`SELECT ${projection} FROM platform.commercial_current WHERE organization_id=${org} AND kind='offer' AND id=${id}
    AND payload->>'state'='Finalizada' AND (payload->>'expires')::date>=(now() AT TIME ZONE 'America/Sao_Paulo')::date`);
    if(!r||seller&&r.payload.seller!==seller)throw missing();
    const expected=this.token(org,id,r.revision);
    if(token===undefined)return {token:expected};
    if(token!==expected)throw missing();
    const {advertised,price,trade,balance,terms,expires,description,representative}=r.payload;
    return {advertised,price,trade,balance,terms,expires,description,representative,revision:r.revision};
 }
 async save(org:string,actor:string,kind:Kind,body:unknown,manager:boolean,inventory:Vehicles){
   const c=parse(command,body);
   const schema:z.ZodType=schemas[kind];
   c.payload=parse(schema,c.payload);
   if(kind==="deal"||kind==="task"){
     const {seller}=c.payload as {seller:string};
     if(!manager&&seller!==actor||!(await this.team(org)).some(u=>u.id===seller))throw new BadRequestException("Responsável não autorizado.");
   }
   return this.db.transaction(async tx=>{
     await lockRadar(tx,org);
     if(kind==="settings"&&c.id!==org||kind==="showroom"&&c.vehicle!==c.id)throw new BadRequestException("Vínculo inválido.");
     const old=await current(tx,org,kind,c.id);
     const reopen=kind==="sale"&&old?.payload.voided===true;
     if((old?.revision??0)!==c.revision||old&&(old.vehicle!==c.vehicle||!reopen&&old.parent!==c.parent))throw new ConflictException("Atualize o registro antes de salvar.");
     if(kind==="deal"||kind==="task"){
       if(!c.parent||kind==="deal"&&!c.vehicle)throw new BadRequestException("Selecione o vínculo.");
       if(!manager&&old&&old.payload.seller!==actor)throw missing();
       if(kind==="deal"){
         if(old?.payload.stage==="Venda concluída")throw new ConflictException("Negociação encerrada.");
         if(!(await tx.execute(sql`SELECT 1 FROM platform.automotive_leads WHERE organization_id=${org} AND id=${c.parent}`)).rows.length)throw missing();
       }else{
         const deal=await current(tx,org,"deal",c.parent);
         if(!deal||!manager&&deal.payload.seller!==actor)throw missing();
       }
     }
     if(kind==="profile"){
       if(c.id!==c.parent||c.vehicle)throw missing();
       const {radar,appointments}=schemas.profile.parse(c.payload);
       const {rows:[match]}=await tx.execute(sql`SELECT count(i.id)::int AS total FROM platform.automotive_leads l
         LEFT JOIN platform.vehicle_radar_interests i ON i.organization_id=l.organization_id AND i.phone=l.phone
           AND i.state='active' AND i.opted_out_at IS NULL AND (i.expires_at IS NULL OR i.expires_at>now())
           AND i.id IN (SELECT jsonb_array_elements_text(${JSON.stringify(radar)}::jsonb)::uuid)
         WHERE l.organization_id=${org} AND l.id=${c.id} GROUP BY l.id`);
       if(!match||match.total!==radar.length)throw missing();
       if(appointments.length&&(await tx.execute(sql`SELECT a.id FROM platform.automotive_leads l
         JOIN platform.visit_appointments a ON a.organization_id=l.organization_id AND a.phone=l.phone AND a.lead_id IS NULL
         WHERE l.organization_id=${org} AND l.id=${c.id} AND a.id IN
           (SELECT jsonb_array_elements_text(${JSON.stringify(appointments)}::jsonb)::uuid)`)).rows.length!==appointments.length)throw missing();
     }
     if(c.vehicle){
       const {rows:[vehicle]}=await tx.execute(sql`SELECT id FROM platform.vehicles WHERE organization_id=${org} AND id=${c.vehicle} AND archived_at IS NULL FOR UPDATE`);
       if(!vehicle)throw missing();
     }
     if(kind==="showroom"){
       const photos=Object.keys(showroom.parse(c.payload).photoGroups??{});
       if(photos.length&&(await tx.execute(sql`SELECT id FROM platform.vehicle_photographs
         WHERE organization_id=${org} AND vehicle_id=${c.id}
         AND id IN (SELECT jsonb_array_elements_text(${JSON.stringify(photos)}::jsonb)::uuid)`)).rows.length!==photos.length)throw missing();
     }
     if(kind==="guide"||kind==="delivery"){
       const data=editorial.strip().parse(c.payload);
       if(data.state==="Publicado"&&!data.authorized)throw new BadRequestException("Confirme a aprovação do material.");
       if(kind==="delivery"){
         const story=schemas.delivery.parse(c.payload);
         if(story.video&&!(await tx.execute(sql`SELECT 1 FROM platform.automotive_testimonials WHERE organization_id=${org} AND id=${story.video}`)).rows.length)throw missing();
         const {rows:[sold]}=await tx.execute(sql`SELECT v.id,coalesce(s.payload->>'saleVersion','1') AS version FROM platform.vehicles v JOIN platform.commercial_current s ON s.organization_id=v.organization_id AND s.id=v.id AND s.kind='sale'
           WHERE v.organization_id=${org} AND v.slug=${story.saleSlug} AND v.commercial_status='sold' AND s.payload->>'delivery'='Entregue' AND s.payload->>'voided' IS NULL`);
         if(!sold&&story.state==="Publicado")throw new ConflictException("Selecione uma venda entregue.");
         if(sold)c.payload={...story,soldVehicle:sold.id,saleVersion:sold.version};
       }
     }
     if(kind==="collection"||kind==="guide"||kind==="delivery"){
       const p=kind==="collection"?schemas.collection.parse(c.payload):editorial.strip().parse(c.payload);
       const slugs=[...new Set([...p.vehicles,p.cover].filter(Boolean))];
       if(slugs.length&&(await tx.execute(sql`SELECT slug FROM platform.vehicles WHERE organization_id=${org} AND archived_at IS NULL AND slug IN (${sql.join(slugs.map(s=>sql`${s}`),sql`,`)})`)).rows.length!==slugs.length)throw missing();
     }
     if(kind==="expense"){
       const cost=schemas.expense.parse(c.payload);
       if(!c.vehicle||c.parent!==c.vehicle||old&&!cost.reason)throw new BadRequestException("Confirme o veículo e justifique a correção.");
       if(cost.category==="Aquisição"&&(await tx.execute(sql`SELECT 1 FROM platform.commercial_current WHERE organization_id=${org} AND vehicle_id=${c.vehicle} AND kind='expense' AND id<>${c.id} AND payload->>'category'='Aquisição'`)).rows.length)throw new ConflictException("Revise a aquisição existente.");
     }
     if(kind==="review"){
       if(!c.parent||c.id!==c.parent||!await current(tx,org,"trade",c.parent))throw missing();
       const data=schemas.review.parse(c.payload);
       if(old?.payload.stock&&!data.acquired)throw new ConflictException("Aquisição registrada. Preserve o vínculo do rascunho.");
       let stock=old?.payload.stock;
       if(data.acquired&&!stock){
         const trade=await current(tx,org,"trade",c.parent);
         const created=await inventory.create(org,actor,{category:String(trade.payload.category),modelYear:Number(trade.payload.year),mileage:Number(trade.payload.mileage)},tx);
         stock=created.id;
       }
       c.payload={...data,stock};
     }
     if(kind==="offer"||kind==="sale"){
       if(!c.parent||!c.vehicle)throw missing();
       const deal=await current(tx,org,"deal",c.parent);
       if(!deal||deal.vehicle!==c.vehicle||!deal.parent||!manager&&deal.payload.seller!==actor)throw missing();
       const {rows:[stock]}=await tx.execute(sql`SELECT v.revision,v.commercial_status AS status,v.price_cents AS price,concat_ws(' ',b.name,m.name,v.version,v.model_year) AS label
         FROM platform.vehicles v LEFT JOIN platform.vehicle_brands b ON b.organization_id=v.organization_id AND b.id=v.brand_id
         LEFT JOIN platform.vehicle_models m ON m.organization_id=v.organization_id AND m.id=v.model_id
         WHERE v.organization_id=${org} AND v.id=${c.vehicle} FOR UPDATE OF v`);
       const review=await current(tx,org,"review",deal.parent);
       if(kind==="offer"){
         const data=schemas.offer.parse(c.payload);
         if(data.state==="Revogada"){
           if(!old)throw missing();
           c.payload={...old.payload,state:data.state};
         }else{
           if(!stock.price||Number(stock.price)<=0||stock.status==="sold"||deal.payload.stage==="Encerrada sem venda")throw new ConflictException("Revise o preço e a negociação.");
           if(data.price<Number(stock.price)&&!data.discount)throw new BadRequestException("Registre a autorização do desconto.");
           const trade=data.useTrade?review?.payload.value:0;
           if(typeof trade!=="number"||trade>data.price)throw new BadRequestException("Revise o valor autorizado da troca.");
           const seller=(await this.team(org)).find(u=>u.id===deal.payload.seller);
           if(!seller)throw missing();
           c.payload={...data,advertised:Number(stock.price),trade,balance:data.price-trade,description:stock.label,representative:seller.name,seller:seller.id};
         }
       }else{
         const data=schemas.sale.parse(c.payload);
         if(c.id!==c.vehicle||data.stockRevision!==Number(stock.revision)||data.day>new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Sao_Paulo"}).format(new Date()))throw new ConflictException("Revise data e estoque.");
         if(old&&!reopen){
           if(!data.reason||stock.status!=="sold"||old.payload.trade!==data.trade||old.payload.offer!==data.offer)throw new ConflictException("Preserve os vínculos e justifique a revisão.");
           c.payload={...old.payload,...data};
         }else{
           if(["Venda concluída","Encerrada sem venda"].includes(String(deal.payload.stage)))throw new ConflictException("Negociação encerrada.");
           const offer=data.offer?await current(tx,org,"offer",data.offer):null;
           if(data.offer&&(!offer||offer.parent!==deal.id||offer.payload.state!=="Finalizada"||String(offer.payload.expires)<new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Sao_Paulo"}).format(new Date())||offer.payload.price!==data.price||offer.payload.useTrade!==data.trade))throw new ConflictException("Revise a proposta.");
           if(data.trade&&(!review?.payload.acquired||review.payload.value==null||Number(review.payload.value)>data.price||offer&&offer.payload.trade!==review.payload.value||
             (await tx.execute(sql`SELECT 1 FROM platform.commercial_current WHERE organization_id=${org} AND kind='sale' AND payload->>'tradeId'=${deal.parent} AND payload->>'voided' IS NULL`)).rows.length))throw new ConflictException("Confirme uma aquisição válida e ainda não utilizada.");
           await inventory.change(org,actor,c.vehicle,data.stockRevision,{type:"status",status:"sold"},tx);
           await append(tx,org,"deal",actor,{...deal,payload:{...deal.payload,stage:"Venda concluída"}});
           const {rows:[lead]}=await tx.execute(sql`SELECT source FROM platform.automotive_leads WHERE organization_id=${org} AND id=${deal.parent}`);
           c.payload={...data,saleVersion:c.revision+1,seller:deal.payload.seller,lead:deal.parent,source:lead.source,offerRevision:offer?.revision,tradeId:data.trade?deal.parent:null,tradeValue:data.trade?review?.payload.value:0};
         }
       }
     }
     await append(tx,org,kind,actor,c);
     return {id:c.id,revision:c.revision+1};
   });
 }
}
