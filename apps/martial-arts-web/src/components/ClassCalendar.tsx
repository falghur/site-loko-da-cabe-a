import { calendarRange } from "../lib/calendar-days";
import { useState } from "react";
import type { ScheduleData } from "./PortalApp";

// Treat dates as school calendar days, independently of the device timezone.
const dateKey = (date: Date) => date.toISOString().slice(0,10);
const dayLabel = new Intl.DateTimeFormat("pt-BR", { dateStyle: "full", timeZone: "UTC" });
const monthLabel = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" });

type CalendarEvent = {id:string; name:string; state:string; startsAt:string; endsAt:string; timezone:string; location:string};
export function ClassCalendar({ lessons, next, events, eventLink }: { events: CalendarEvent[]; eventLink:string; lessons: ScheduleData["upcoming"]; next: ScheduleData["nextClass"] }) {
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(new Date());
  const [selected, select] = useState(next?.date ?? lessons[0]?.date ?? today);
  const date = new Date(selected + "T00:00:00Z");
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth();
  const first = new Date(Date.UTC(year,month,1));
  const days = new Date(Date.UTC(year,month+1,0)).getUTCDate();
  const entries = next && !lessons.some(item => item.classId === next.classId && item.date === next.date && item.startsAt === next.startsAt)
    ? [next, ...lessons] : lessons;
  const daily = entries.filter(item => item.date === selected);
  const published = events.filter(event => event.state === "published").map(event => {
    const timeZone = event.timezone || "America/Sao_Paulo";
    const start = new Date(event.startsAt);
    const end = new Date(event.endsAt);
    return { ...event, ...calendarRange(event.startsAt, event.endsAt, timeZone),
      label: new Intl.DateTimeFormat("pt-BR",{day:"2-digit", month:"2-digit", hour:"2-digit", minute:"2-digit", timeZone}).formatRange(start,end) };
  });
  const eventsOn = (key:string) => published.filter(event => event.from <= key && key <= event.to);
  const dailyEvents = eventsOn(selected);
  function shift(offset: number) {
    const start = dateKey(new Date(Date.UTC(year,month+offset,1)));
    select(entries.find(item => item.date.startsWith(start.slice(0,7)))?.date ?? start);
  }
  return <section className="portal-calendar portal-card" aria-label="Calendário de aulas e eventos">
    <div>
      <div className="calendar-tools">
        <h3 aria-live="polite">{monthLabel.format(first)}</h3>
        <button type="button" onClick={() => select(today)}>Hoje</button>
        <button type="button" aria-label="Mês anterior" onClick={() => shift(-1)}>‹</button>
        <button type="button" aria-label="Próximo mês" onClick={() => shift(1)}>›</button>
      </div>
      <div className="calendar-grid">
        {["Dom","Seg","Ter","Qua","Qui","Sex","Sáb"].map(label => <span key={label}>{label}</span>)}
        {Array.from({ length: days }, (_, i) => {
          const current = new Date(Date.UTC(year,month,i+1));
          const key = dateKey(current);
          const count = entries.filter(item => item.date === key).length;
          const eventCount = eventsOn(key).length;
          return <button type="button" key={key} style={i === 0 ? {gridColumnStart:first.getUTCDay()+1} : undefined}
            aria-label={dayLabel.format(current) + (count ? `, ${count} ${count === 1 ? "aula" : "aulas"}` : "") + (eventCount ? `, ${eventCount} ${eventCount===1 ? "evento" : "eventos"}` : "")}
            aria-pressed={key === selected} aria-current={key === today ? "date" : undefined}
            data-lesson={count + eventCount > 0 || undefined} onClick={() => select(key)}>{i+1}</button>;
        })}
      </div>
      <small>● Dia com aula ou evento</small>
    </div>
    <div className="calendar-detail" aria-live="polite">
      <span className="eyebrow">Agenda do dia</span>
      <h3>{dayLabel.format(date)}</h3>
      {dailyEvents.map(event => <article key={event.id}>
        <strong>{event.name}</strong><div>{event.label}</div>
        {event.location && <small>{event.location}</small>}
        <div><a href={eventLink}>Consultar eventos</a></div>
      </article>)}
      {daily.length ? daily.map((item,index) => <article key={index}>
        <strong>{item.startsAt} – {item.endsAt}</strong>
        <div>{item.disciplineName} · {item.className}</div>
        {item.location && <small>{item.location}</small>}
      </article>) : !dailyEvents.length && <p>Nenhuma aula na lista de próximas aulas para este dia.</p>}
      {next && next.date !== selected && <button type="button" onClick={() => select(next.date)}>Ir para a próxima aula →</button>}
    </div>
  </section>;
}
