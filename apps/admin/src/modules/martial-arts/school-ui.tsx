import { ArrowLeft, Search } from "lucide-react";
import { Link } from "react-router-dom";
import { useState, type KeyboardEvent, type ReactNode } from "react";
import { Button } from "../../components/ui";
import { Modal } from "../../components/modal";

const currency = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
export function formatBrl(cents: string | number) {
  const amount = BigInt(cents);
  return currency.formatToParts(amount / 100n).map((part) =>
    part.type === "fraction" ? String(amount % 100n).padStart(2, "0") : part.value).join("");
}

export function SchoolTable({ label, columns, children }: { label: string; columns: string[]; children: ReactNode }) {
  return <div className="school-table-scroll" role="region" aria-label={label} tabIndex={0}>
    <table className="stock-table">
      <caption className="sr-only">{label}</caption>
      <thead><tr>{columns.map((column) => <th key={column} scope="col">{column}</th>)}</tr></thead>
      <tbody>{children}</tbody>
    </table>
  </div>;
}

export type SchoolTabOption = { id: string; label: string; count?: number };

export function SchoolTabs({ label, items, active, onChange, idPrefix }: {
  label: string; items: SchoolTabOption[]; active: string; onChange: (id: string) => void; idPrefix: string;
}) {
  function moveFocus(event: KeyboardEvent<HTMLDivElement>) {
    const keys: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1, Home: -items.length, End: items.length };
    const step = keys[event.key];
    if (step === undefined) return;
    event.preventDefault();
    const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("[role='tab']")];
    const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const next = event.key === "Home" ? 0 : event.key === "End" ? items.length - 1 : (current + step + items.length) % items.length;
    buttons[next]?.focus();
    onChange(items[next]?.id ?? active);
  }
  return <div className="school-tabs" role="tablist" aria-label={label} onKeyDown={moveFocus}>
    {items.map(item => <button key={item.id} id={`${idPrefix}-tab-${item.id}`} type="button" role="tab"
      aria-selected={active === item.id} aria-controls={`${idPrefix}-panel-${item.id}`} tabIndex={active === item.id ? 0 : -1}
      onClick={() => onChange(item.id)}>
      {item.label}{item.count !== undefined && <span className="school-tab-count">{item.count}</span>}
    </button>)}
  </div>;
}

export function SchoolTabPanel({ id, tabId, active, children }: {
  id: string; tabId: string; active: boolean; children: ReactNode;
}) {
  return <section id={id} className="school-tab-panel" role="tabpanel" aria-labelledby={tabId} tabIndex={0} hidden={!active}>
    {children}
  </section>;
}

export function SchoolStatus({ tone, children }: { tone: "neutral" | "positive" | "warning" | "danger"; children: ReactNode }) {
  return <span className="school-status" data-tone={tone}>{children}</span>;
}

export function FormDialog({ title, children, control }: {
  title: string; children: ReactNode; control?: { open: boolean; onChange: (open: boolean) => void };
}) {
  const [localOpen, setLocalOpen] = useState(false);
  const open = control?.open ?? localOpen;
  const setOpen = control?.onChange ?? setLocalOpen;
  return <div>
    <Button className="primary" onClick={() => setOpen(true)}>{title}</Button>
    {open && <Modal title={title} close={() => setOpen(false)}>
      {children}
      <div className="stock-actions school-dialog-footer"><Button onClick={() => setOpen(false)}>Fechar</Button></div>
    </Modal>}
  </div>;
}

export function SchoolSearch({ value, onChange, label = "Buscar aluno" }: {
  value: string; onChange: (value: string) => void; label?: string;
}) {
  return <label className="field school-search">{label}
    <span className="school-search-control"><Search size={18} aria-hidden="true" />
      <input type="search" className="input" value={value} onChange={(event) => onChange(event.target.value)}
        placeholder="Digite o nome do aluno" maxLength={100} />
    </span>
  </label>;
}

export function SchoolBack({ children, to, onClick }: { children: ReactNode; to: string; onClick?: never } |
  { children: ReactNode; to?: never; onClick: () => void }) {
  const content = <><ArrowLeft size={18} aria-hidden="true" />{children}</>;
  const style = { backgroundColor: "var(--surface)", color: "var(--foreground)" };
  return to !== undefined ? <Link className="button school-back" style={style} to={to}>{content}</Link>
    : <Button className="school-back" style={style} onClick={onClick}>{content}</Button>;
}
