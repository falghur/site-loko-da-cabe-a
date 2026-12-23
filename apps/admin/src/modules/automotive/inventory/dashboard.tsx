import {Operations} from "./operations";
import { useState } from "react";
import { ChartFilter, dayTick, monthTick, periodLabel, useChartPeriod } from "../../../components/chart-period";
import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { DashboardCharts } from "../../../components/dashboard-charts";
import { Feedback, Loading } from "../../../components/ui";
import { adminRequest } from "../../../lib/auth-api";

const count = z.number().int().nonnegative();
const timeline = z.array(z.object({ date: z.iso.date(), additions: count, sales: count }));
const overview = z.object({
  available: count, reserved: count, sold: count,
  months: timeline, days: timeline,
});
export function InventoryDashboard({ userId, orgId }: { userId: string; orgId: string }) {
  const [publication,setPublication] = useState("");
  const selection = useState<0 | 1>(0);
  const { dates, controls } = useChartPeriod("6m","Período da movimentação");
  const params = new URLSearchParams(dates);
  if (publication) params.set("publication",publication);
  const query = useQuery<z.infer<typeof overview>>({
    queryKey: ["inventory", userId, orgId, "dashboard", params.toString()],
    placeholderData: (previous, query) => query?.queryKey[1] === userId && query.queryKey[2] === orgId ? previous : undefined,
    queryFn: async ({ signal }) => overview.parse(await (await adminRequest("/admin/automotive/"+orgId+"/dashboard?"+params, { signal })).json()),
  });
  const data = query.data;
  const daily = Boolean(data?.days.length);
  const points = (key: "additions" | "sales") => (daily ? data?.days : data?.months)?.map(item => ({
    label: daily ? dayTick(item.date) : monthTick(item.date), value: item[key],
  })) ?? [];
  return <>
    {query.isPending ? <Loading>Carregando indicadores…</Loading> :
      query.isError || !data ? <Feedback title="Indicadores de estoque indisponíveis" error/> :
      <DashboardCharts selection={selection} periodFilter={controls}
          groupFilter={<ChartFilter><select aria-label="Publicação no estoque" value={publication} onChange={e=>setPublication(e.target.value)}>
              <option value="">Todas</option><option value="published">Publicados</option>
              <option value="draft">Rascunhos</option><option value="hidden">Ocultos</option>
            </select></ChartFilter>}
          title="Situação dos veículos" subtitle="Cadastros atuais não arquivados" groups={[
        { label: "Disponíveis", value: data.available }, { label: "Reservados", value: data.reserved }, { label: "Vendidos", value: data.sold },
      ]} period="Movimentação" series={[
        { label: "Cadastros", points: points("additions"), note: periodLabel(dates)+" · Inclui arquivados." },
        { label: "Vendas", points: points("sales"), note: periodLabel(dates)+" · Inclui arquivados." },
      ]}/>}
    <Operations user={userId} org={orgId} dates={dates}/>
  </>;
}
