import { CalendarDays, ChevronDown, ListFilter } from "lucide-react";
import { type ReactNode, useState } from "react";

export function ChartFilter({children, calendar = false}: {children: ReactNode; calendar?: boolean}) {
  const Icon = calendar ? CalendarDays : ListFilter;
  return <span className="chart-select">
    <Icon size={15} aria-hidden="true"/>{children}<ChevronDown size={14} aria-hidden="true"/>
  </span>;
}

const day = 86400000;
const today = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(new Date());
const presets = {
  "7d": "Últimos 7 dias", "30d": "Últimos 30 dias", "90d": "Últimos 90 dias",
  "1m": "Este mês", "3m": "Últimos 3 meses", "6m": "Últimos 6 meses",
  "12m": "Últimos 12 meses", year: "Este ano", custom: "Personalizado",
};
type Preset = keyof typeof presets;

export function range(preset: Exclude<Preset, "custom">) {
  const to = today();
  const date = new Date(to);
  if (preset === "year") date.setUTCMonth(0, 1);
  else if (preset.endsWith("m")) date.setUTCMonth(date.getUTCMonth() - parseInt(preset) + 1, 1);
  else date.setUTCDate(date.getUTCDate() - parseInt(preset) + 1);
  return { from: date.toISOString().slice(0,10), to };
}

export function useChartPeriod(initial: Exclude<Preset, "custom">, label: string) {
  const [preset,setPreset] = useState<Preset>(initial);
  const [dates,setDates] = useState(() => range(initial));
  const [draft,setDraft] = useState(dates);
  const span = (Date.parse(draft.to) - Date.parse(draft.from)) / day;
  const valid = span >= 0 && span <= 1096 && draft.from >= "0001-01-01" && draft.to <= "9999-12-31";
  const controls = <div className="chart-filters">
    <ChartFilter calendar>
      <select aria-label={label} value={preset} onChange={event => {
        const value = event.target.value as Preset;
        setPreset(value);
        if (value === "custom") setDraft(dates);
        else setDates(range(value));
      }}>
        {Object.entries(presets).map(([key,text]) => <option key={key} value={key}>{text}</option>)}
      </select>
    </ChartFilter>
    {preset === "custom" && <>
      <label>De<input type="date" value={draft.from} onChange={e=>setDraft({...draft,from:e.target.value})}/></label>
      <label>Até<input type="date" value={draft.to} onChange={e=>setDraft({...draft,to:e.target.value})}/></label>
      <button type="button" className="button" disabled={!valid} onClick={()=>setDates(draft)}>Aplicar</button>
      {!valid && <small role="alert">Escolha datas em ordem cronológica, com até três anos de intervalo.</small>}
    </>}
  </div>;
  return { dates, controls };
}

export const dateLabel = (iso: string) => iso.split("-").reverse().join("/");
export const periodLabel = ({from,to}: {from:string;to:string}) => dateLabel(from)+" – "+dateLabel(to);
const month = new Intl.DateTimeFormat("pt-BR", { month: "short", year:"2-digit", timeZone: "UTC" });
export const monthTick = (iso: string) => month.format(new Date(iso)).replace(". de ", "/").replace(".", "");
export function dayTick(iso: string) { return dateLabel(iso).slice(0,5); }
