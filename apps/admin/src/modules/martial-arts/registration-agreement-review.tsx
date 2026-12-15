import { useStudentSearch } from "./student-search";
import { useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { adminRequest, type Identity, type Organization } from "../../lib/auth-api";
import { agreementOptionsSchema } from "./agreement-creator";
import { formatBrl } from "./school-ui";
import { parseStoreMoney, StoreMoneyInput } from "./store-money";

export const requestedAgreementSchema = z.object({
  planId: z.string(), planName: z.string(), planRevision: z.number(), priceCents: z.string(),
  modalities: z.array(z.object({ disciplineId: z.string(), name: z.string(), weeklyLessons: z.number() })),
  slots: z.array(z.object({ weeklySessionId: z.string(), disciplineId: z.string(), className: z.string(), weekday: z.number(), startsAt: z.string(), endsAt: z.string() })),
});
type Snapshot = z.infer<typeof requestedAgreementSchema>;
type Candidate = { id: string; fullName: string; dateOfBirth: string };
const days = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

export function RegistrationAgreementReview({ org, user, requested, candidates, onApprove, lockedStudentId }: {
  org: Organization; user: Identity; requested: Snapshot | null; candidates: Candidate[]; lockedStudentId?: string;
  onApprove: (studentId: string | null, agreement: unknown, confirmChangedTerms: boolean) => Promise<void>;
}) {
  const studentSearch = useStudentSearch();
  const [studentId, setStudentId] = useState(lockedStudentId ?? "");
  const [planId, setPlanId] = useState(requested?.planId ?? "");
  const [selected, setSelected] = useState<Record<string, string[]>>(() => Object.fromEntries((requested?.modalities ?? []).map((item) => [item.disciplineId, requested?.slots.filter((slot) => slot.disciplineId === item.disciplineId).map((slot) => slot.weeklySessionId) ?? []])));
  const [enrollments, setEnrollments] = useState<Record<string, string>>({});
  const [replaceId, setReplaceId] = useState("");
  const [confirmChanged, setConfirmChanged] = useState(false);
  const [message, setMessage] = useState("");
  const options = useQuery({
    queryKey: ["school", user.id, org.id, "registration-agreement-options", studentId],
    enabled: candidates.length === 0 || Boolean(studentId),
    queryFn: async ({ signal }) => agreementOptionsSchema.parse(await (await adminRequest(`/admin/martial-arts/${org.id}/enrollments/agreements/options${studentId ? `?studentId=${encodeURIComponent(studentId)}` : ""}`, { signal })).json()),
  });
  const data = options.data;
  const plan = data?.plans.find((item) => item.id === planId);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setMessage("");
    try {
      if (!data || !plan || (candidates.length && !studentId)) throw new Error("Selecione o aluno e um plano disponível.");
      const form = new FormData(event.currentTarget);
      const agreedCents = parseStoreMoney(String(form.get("agreed") ?? ""));
      const modalities = plan.modalities.map((modality) => {
        const ids = selected[modality.disciplineId] ?? [];
        if (ids.length !== modality.weeklyLessons) throw new Error(`${modality.name}: selecione ${modality.weeklyLessons} horário(s).`);
        const enrollmentId = enrollments[modality.disciplineId] || null;
        const enrollment = enrollmentId ? data.enrollments.find((item) => item.id === enrollmentId && item.disciplineId === modality.disciplineId) : null;
        if (enrollmentId && !enrollment) throw new Error("Matrícula indisponível. Atualize as opções.");
        return { disciplineId: modality.disciplineId, enrollmentId, enrollmentRevision: enrollment?.revision ?? null,
          slots: ids.map((id) => { const slot = data.slots.find((item) => item.weeklySessionId === id && item.disciplineId === modality.disciplineId); if (!slot) throw new Error("Um horário mudou. Atualize as opções."); return { weeklySessionId: id, classRevision: slot.classRevision }; }) };
      });
      const replacement = data.agreements.find((item) => item.id === replaceId);
      await onApprove(studentId || null, { planId: plan.id, planRevision: plan.revision, agreedCents,
        priceOverrideReason: String(form.get("reason") ?? "").trim() || null, startsOn: String(form.get("startsOn") ?? ""),
        dueDay: Number(form.get("dueDay")), replacesStudentPlan: replacement ? { id: replacement.id, revision: replacement.revision } : null, modalities }, confirmChanged);
    } catch (error) { setMessage(error instanceof Error ? error.message : "Não foi possível aprovar."); }
  }
  return <form className="stock-form" onSubmit={(event) => void submit(event)}>
    {requested && <><h3>Plano solicitado</h3><p>{requested.planName} · {formatBrl(requested.priceCents)}/mês</p>
      <ul>{requested.slots.map((slot) => <li key={slot.weeklySessionId}>{slot.className} · {days[slot.weekday]} {slot.startsAt}–{slot.endsAt}</li>)}</ul></>}
    {candidates.length > 1 && studentSearch.field()}
    {candidates.length > 0 && <label>Cadastro correspondente<select required value={studentId} onChange={(event) => { setStudentId(event.target.value); setEnrollments({}); setReplaceId(""); }}><option value="">Selecione após revisar a identidade</option>{candidates.filter(item => item.id === studentId || studentSearch.matches(item.fullName)).map((item) => <option key={item.id} value={item.id}>{item.fullName} · {item.dateOfBirth.slice(0, 10)}</option>)}</select></label>}
    {options.isPending && <p>Carregando opções atuais…</p>}{options.isError && <p role="alert">Não foi possível carregar as opções de contrato.</p>}
    {data && <><label>Plano revisado<select required value={planId} onChange={(event) => { setPlanId(event.target.value); setSelected({}); setEnrollments({}); }}><option value="">Selecione</option>{data.plans.map((item) => <option key={item.id} value={item.id}>{item.name} · {formatBrl(item.priceCents)}</option>)}</select></label>
      {plan && <><p>Preço atual: {formatBrl(plan.priceCents)} por mês.</p>
        <label>Início da vigência<input name="startsOn" type="date" required/></label><label>Dia de vencimento<input name="dueDay" type="number" min={1} max={28} required/></label>
        <label>Valor acordado (R$)<StoreMoneyInput key={plan.id} name="agreed" cents={plan.priceCents} required/></label><label>Motivo de valor diferente<input name="reason" maxLength={500}/></label>
        {data.agreements.length > 0 && <label>Contrato a substituir<select value={replaceId} onChange={(event) => setReplaceId(event.target.value)}><option value="">Nenhum</option>{data.agreements.map((item) => <option key={item.id} value={item.id}>{item.planName} · {item.startsOn}</option>)}</select></label>}
        {plan.modalities.map((modality) => <fieldset key={modality.disciplineId}><legend>{modality.name} · {modality.weeklyLessons} aulas por semana</legend>
          {studentId && <label>Matrícula<select value={enrollments[modality.disciplineId] ?? ""} onChange={(event) => setEnrollments({ ...enrollments, [modality.disciplineId]: event.target.value })}><option value="">Criar matrícula</option>{data.enrollments.filter((item) => item.disciplineId === modality.disciplineId && ["active", "suspended"].includes(item.status)).map((item) => <option key={item.id} value={item.id}>Existente desde {item.startDate}</option>)}</select></label>}
          {data.slots.filter((slot) => slot.disciplineId === modality.disciplineId).map((slot) => <label key={slot.weeklySessionId}><input type="checkbox" checked={(selected[modality.disciplineId] ?? []).includes(slot.weeklySessionId)} onChange={(event) => setSelected((current) => ({ ...current, [modality.disciplineId]: event.target.checked ? [...(current[modality.disciplineId] ?? []), slot.weeklySessionId] : (current[modality.disciplineId] ?? []).filter((id) => id !== slot.weeklySessionId) }))}/>{slot.className} · {days[slot.weekday]} {slot.startsAt}–{slot.endsAt}</label>)}
        </fieldset>)}
        {requested && <label><input type="checkbox" checked={confirmChanged} onChange={(event) => setConfirmChanged(event.target.checked)}/> Confirmei quaisquer alterações no plano ou valor solicitado.</label>}
        <button className="button">Aprovar solicitação e contrato</button>
      </>}
    </>}
    {message && <p role="alert">{message}</p>}
  </form>;
}
