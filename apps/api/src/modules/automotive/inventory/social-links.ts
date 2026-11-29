import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { sql } from "@platform/database";
import { parseInstagramPublication, instagramTitleSchema } from "@platform/automotive-contracts/instagram";
import { DatabaseService } from "../../../core/database/database.service.js";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const fail = () => { throw new BadRequestException("Informe um link válido do Instagram."); };
@Injectable()
export class VehicleSocialLinks {
  private readonly db: DatabaseService["connections"]["automotive"]["db"];
  constructor(@Inject(DatabaseService) database: DatabaseService) { this.db = database.connections.automotive.db; }
  async list(org: string, vehicle: string) {
    const { rows } = await this.db.execute(sql`SELECT id, content_type AS "contentType", url, title, display_order AS "order"
      FROM platform.vehicle_social_links WHERE organization_id=${org} AND vehicle_id=${vehicle} ORDER BY display_order`);
    return rows;
  }
  async mutate(org: string, vehicle: string, actor: string, input: { revision: number; action: "create"|"update"|"delete"|"reorder"; id?: string; url?: string; title?: string|null; ids?: string[] }) {
    if (!Number.isSafeInteger(input.revision) || input.revision < 1) fail();
    if (input.id && !uuid.test(input.id)) fail();
    if (input.action === "create" && (!input.url || !parseInstagramPublication(input.url))) fail();
    if (input.action === "update" && input.url !== undefined && !parseInstagramPublication(input.url)) fail();
    let title: string|null|undefined;
    if (input.title !== undefined) { const parsed = instagramTitleSchema.safeParse(input.title); if (!parsed.success) fail(); title=parsed.data; }
    if (input.action === "reorder" && (!Array.isArray(input.ids) || input.ids.length > 20 || new Set(input.ids).size !== input.ids.length || input.ids.some(id => !uuid.test(id)))) fail();
    try { return await this.db.transaction(async tx => {
      const { rows: [v] } = await tx.execute(sql`SELECT revision, commercial_status AS status, publication_status AS publication, archived_at AS archivedAt FROM platform.vehicles WHERE organization_id=${org} AND id=${vehicle} FOR UPDATE`);
      if (!v) throw new NotFoundException("Veículo não encontrado.");
      if (v.archivedAt) throw new ConflictException("Veículo arquivado não pode ser alterado.");
      if (Number(v.revision)!==input.revision) throw new ConflictException("O veículo foi alterado em outra operação. Atualize os dados e tente novamente.");
      const { rows: before } = await tx.execute(sql`SELECT id, content_type AS "contentType", url, title, display_order AS "order" FROM platform.vehicle_social_links WHERE organization_id=${org} AND vehicle_id=${vehicle} ORDER BY display_order`);
      const previousLinks = structuredClone(before);
      if (input.action === "create") {
        if (before.length>=20) throw new ConflictException("Cada veículo pode ter até 20 links.");
        const publication=parseInstagramPublication(input.url!)!;
        const { rows:[row] }=await tx.execute(sql`INSERT INTO platform.vehicle_social_links (organization_id,vehicle_id,content_type,url,title,display_order)
          VALUES (${org},${vehicle},${publication.contentType},${publication.url},${title??null},${before.length}) RETURNING id,content_type AS "contentType",url,title,display_order AS "order"`);
        before.push(row);
      } else if(input.action==="update") {
        if(!input.id) fail();
        const publication=input.url===undefined?undefined:parseInstagramPublication(input.url)!;
        const { rows }=await tx.execute(sql`UPDATE platform.vehicle_social_links SET
          content_type=coalesce(${publication?.contentType??null},content_type), url=coalesce(${publication?.url??null},url),
          title=CASE WHEN ${title!==undefined} THEN ${title??null} ELSE title END, updated_at=now()
          WHERE organization_id=${org} AND vehicle_id=${vehicle} AND id=${input.id} RETURNING id`);
        if(!rows.length) throw new NotFoundException("Link não encontrado.");
        const { rows:after }=await tx.execute(sql`SELECT id,content_type AS "contentType",url,title,display_order AS "order" FROM platform.vehicle_social_links WHERE organization_id=${org} AND vehicle_id=${vehicle} ORDER BY display_order`);
        before.splice(0,before.length,...after);
      } else if(input.action==="delete") {
        if(!input.id) fail();
        const { rows }=await tx.execute(sql`DELETE FROM platform.vehicle_social_links WHERE organization_id=${org} AND vehicle_id=${vehicle} AND id=${input.id} RETURNING id`);
        if(!rows.length) throw new NotFoundException("Link não encontrado.");
        const { rows:after }=await tx.execute(sql`SELECT id,content_type AS "contentType",url,title,display_order AS "order" FROM platform.vehicle_social_links WHERE organization_id=${org} AND vehicle_id=${vehicle} ORDER BY display_order`);
        for(let i=0;i<after.length;i++) await tx.execute(sql`UPDATE platform.vehicle_social_links SET display_order=${i} WHERE organization_id=${org} AND vehicle_id=${vehicle} AND id=${after[i].id}`);
        before.splice(0,before.length,...after.map((r,i)=>({...r,order:i})));
      } else {
        if(input.ids!.length!==before.length || input.ids!.some(id=>!before.some(r=>r.id===id))) fail();
        for(let i=0;i<input.ids!.length;i++) await tx.execute(sql`UPDATE platform.vehicle_social_links SET display_order=${i},updated_at=now() WHERE organization_id=${org} AND vehicle_id=${vehicle} AND id=${input.ids![i]}`);
        before.sort((a,b)=>input.ids!.indexOf(String(a.id))-input.ids!.indexOf(String(b.id)));
        before.forEach((row,i)=>row.order=i);
      }
      const { rows:[updated] }=await tx.execute(sql`UPDATE platform.vehicles SET revision=revision+1,updated_at=now() WHERE organization_id=${org} AND id=${vehicle} RETURNING revision`);
      const current={ status:v.status,publication:v.publication,archived:false,revision:updated.revision,socialLinks:before };
      await tx.execute(sql`INSERT INTO platform.vehicle_events (organization_id,vehicle_id,actor_id,event_type,previous_state,new_state)
        VALUES (${org},${vehicle},${actor},'social_links_changed',${JSON.stringify({status:v.status,publication:v.publication,archived:false,revision:input.revision,socialLinks:previousLinks})}::jsonb,${JSON.stringify(current)}::jsonb)`);
      return {revision:updated.revision,items:before};
    }); } catch(error) {
      const cause=error instanceof Error&&error.cause?error.cause:error;
      const code=(cause as {code?:string})?.code;
      if(code==="23505") throw new ConflictException("Este link já está associado ao veículo.");
      throw error;
    }
  }
}
