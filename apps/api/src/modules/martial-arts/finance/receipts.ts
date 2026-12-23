import { sql } from "@platform/database";

// Identified purchases already have payments against a charge. Only direct,
// explicitly paid sales without a charge contribute an additional receipt.
export function schoolReceipts(org:string, includeDirectSales:boolean) {
  return sql`SELECT p.payment_date,p.reversed_at,p.amount_cents,c.kind
    FROM platform.payments p JOIN platform.charges c
      ON c.organization_id=p.organization_id AND c.id=p.charge_id
    WHERE p.organization_id=${org}
    ${includeDirectSales ? sql`UNION ALL
      SELECT (s.created_at AT TIME ZONE coalesce((SELECT timezone FROM platform.school_settings
        WHERE organization_id=s.organization_id),'America/Sao_Paulo'))::date,
        r.created_at,s.net_cents,'store'
      FROM platform.store_sales s LEFT JOIN platform.store_sale_reversals r
        ON (r.organization_id,r.sale_id)=(s.organization_id,s.id)
      WHERE s.organization_id=${org} AND s.charge_id IS NULL AND s.point_of_sale_method IS NOT NULL` : sql``}`;
}
