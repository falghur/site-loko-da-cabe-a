const colors = {
  Branca: "#FFFFFF", Amarela: "#FACC15", Laranja: "#F97316", Verde: "#15803D",
  Azul: "#1D4ED8", Marrom: "#854D30", Preta: "#171717", "Vermelha I": "#DC2626", "Vermelha II": "#991B1B",
};
const sequences = {
  "krav-maga-bukan": [["Branca",6],["Amarela",6],["Laranja",12],["Verde",24],["Azul",24],["Marrom",36],["Preta",null]],
  "shen-zhen-tao": [["Branca",6],["Azul",6],["Amarela",6],["Laranja",6],["Verde",18],["Vermelha I",12],["Vermelha II",24],["Preta",null]],
};
const normalize = name => name.trim().toLowerCase().replace(/^faixa\s+/, "").replace(/\s+/g," ");

// Caller owns the transaction. Never match by colour, position or student history.
export async function provisionBelts(db, org) {
  await db.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 1501))", [org]);
  await db.query("LOCK TABLE platform.progression_levels IN SHARE ROW EXCLUSIVE MODE");
  const { rows: fixed } = await db.query(
    "SELECT discipline_id,slug,official_belts FROM platform.fixed_modalities WHERE organization_id=$1 FOR UPDATE", [org]);
  if (fixed.length !== 2 || fixed.some(d => !Object.hasOwn(sequences,d.slug))) throw Error("Confira as modalidades fixas.");
  const report = { created: 0, matched: 0, unchanged: 0, review: [] };
  for (const {discipline_id: discipline, slug, official_belts: locked} of fixed) {
    const { rows } = await db.query("SELECT * FROM platform.progression_levels WHERE organization_id=$1 AND discipline_id=$2", [org,discipline]);
    const sequence = sequences[slug];
    let order = Math.max(-1,...rows.map(row=>row.display_order)) + 1;
    for (const [index,[name,months]] of sequence.entries()) {
      const position = index + 1;
      const matches = rows.filter(row => normalize(row.name) === normalize(name));
      const row = matches[0];
      if (matches.length > 1 || (row && (!row.active || (row.official_position !== null && row.official_position !== position)))) {
        throw Error(slug+" / "+name+" em conflito. Revisar níveis "+matches.map(r=>r.id).join(", "));
      }
      if (locked) {
        if (row?.official_position !== position) throw Error(slug+" / "+name+" divergente. Revisar catálogo.");
        report.unchanged++;
      } else if (row) {
        if ((months === null && row.minimum_months !== null) || row.minimum_months === 0) throw Error(slug+" / "+name+" com prazo incompatível. Revisar nível "+row.id);
        await db.query(`UPDATE platform.progression_levels SET official_position=$3,display_order=$4,
          color=coalesce(color,$5),minimum_months=coalesce(minimum_months,$6),revision=revision+1
          WHERE organization_id=$1 AND id=$2`, [org,row.id,position,order++,colors[name],months]);
        report.matched++;
      } else {
        await db.query(`INSERT INTO platform.progression_levels
          (organization_id,discipline_id,official_position,name,display_order,color,minimum_months)
          VALUES ($1,$2,$3,$4,$5,$6,$7)`,[org,discipline,position,name,order++,colors[name],months]);
        report.created++;
      }
    }
    if (!locked) await db.query("UPDATE platform.fixed_modalities SET official_belts=true WHERE organization_id=$1 AND discipline_id=$2",[org,discipline]);
  }
  report.review = (await db.query("SELECT id,discipline_id FROM platform.progression_levels WHERE organization_id=$1 AND official_position IS NULL ORDER BY id",[org])).rows;
  return report;
}
