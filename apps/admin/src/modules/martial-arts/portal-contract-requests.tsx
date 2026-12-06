import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { adminRequest, type Identity, type Organization } from "../../lib/auth-api";
import { SchoolTable } from "./school-ui";
import { RegistrationAgreementReview } from "./registration-agreement-review";

const snapshot = z.array(z.object({ planName: z.string(), startsOn: z.string(), endsOn: z.string().nullable(), modalities: z.array(z.object({ name: z.string(), weeklyLessons: z.number(), slots: z.array(z.object({ className: z.string(), weekday: z.number(), startsAt: z.string(), endsAt: z.string() })) })) }));
const list = z.object({ items: z.array(z.object({ id: z.string(), studentId: z.string(), studentName: z.string(), type: z.string(), description: z.string(), status: z.string(), revision: z.number(), createdAt: z.string(), currentSnapshot: snapshot })) });
const types: Record<string, string> = { plan: "Plano", modalities: "Modalidades", schedule: "Horários" };
const statuses: Record<string, string> = { pending: "Pendente", approved: "Aprovada", rejected: "Rejeitada", canceled: "Cancelada" };

export function PortalContractRequests({ org, user }: { org: Organization; user: Identity }) {
  const root = `/admin/martial-arts/${org.id}/portal-access/contract-requests`;
  const client = useQueryClient();
  const [selected, setSelected] = useState("");
  const [message, setMessage] = useState("");
  const queryKey = ["school", user.id, org.id, "portal-contract-requests"];
  const query = useQuery({ queryKey, queryFn: async ({ signal }) => list.parse(await (await adminRequest(root, { signal })).json()) });
  const item = query.data?.items.find((entry) => entry.id === selected);
  const canApprove = ["martial_arts.enrollments.manage", "martial_arts.charges.manage", "martial_arts.enrollments.read", "martial_arts.plans.read"].every((permission) => org.permissions.includes(permission));
  const refresh = async () => { await client.invalidateQueries({ queryKey }); };
  async function decide(action: "approve" | "reject", body: unknown) {
    if (!item) return;
    setMessage("");
    await adminRequest(`${root}/${item.id}/${action}`, { method: "POST", headers: { "Content-Type": "application/json", "X-CSRF-Token": user.csrf }, body: JSON.stringify(body) });
    setSelected(""); setMessage(action === "approve" ? "Solicitação e contrato aprovados." : "Solicitação rejeitada."); await refresh();
  }
  return <section className="stock-card"><h2>Solicitações contratuais</h2>
    {query.isPending ? <p>Carregando solicitações…</p> : query.isError ? <p role="alert">Solicitações indisponíveis.</p> : query.data.items.length ? <SchoolTable label="Solicitações contratuais" columns={["Aluno", "Solicitação", "Situação", "Ação"]}>
      {query.data.items.map((entry) => <tr key={entry.id}><td>{entry.studentName}</td><td>{types[entry.type] ?? entry.type}: {entry.description}</td><td>{statuses[entry.status] ?? entry.status}</td><td>{entry.status === "pending" && <button className="button" onClick={() => { setSelected(entry.id); setMessage(""); }}>Revisar</button>}</td></tr>)}
    </SchoolTable> : <p>Nenhuma solicitação recebida.</p>}
    {item?.status === "pending" && <div><h3>Revisar solicitação de {item.studentName}</h3><p>{item.description}</p>
      <h4>Contrato registrado no momento do pedido</h4>
      {item.currentSnapshot.length ? item.currentSnapshot.map((contract, index) => <div key={`${contract.planName}:${contract.startsOn}:${index}`}><strong>{contract.planName} · {contract.startsOn}{contract.endsOn ? ` até ${contract.endsOn}` : ""}</strong>
        {contract.modalities.map((modality, modalityIndex) => <p key={`${modality.name}:${modalityIndex}`}>{modality.name} · {modality.weeklyLessons} aula(s) por semana: {modality.slots.map((slot) => `${slot.className}, dia ${slot.weekday}, ${slot.startsAt}–${slot.endsAt}`).join("; ")}</p>)}</div>) : <p>Nenhum contrato registrado no momento do pedido.</p>}
      <button className="button" onClick={() => void decide("reject", { revision: item.revision }).catch((error: unknown) => setMessage(error instanceof Error ? error.message : "Não foi possível rejeitar."))}>Rejeitar</button>
      {canApprove ? <RegistrationAgreementReview key={item.id} org={org} user={user} requested={null} candidates={[]} lockedStudentId={item.studentId} onApprove={async (_studentId, agreement) => decide("approve", { revision: item.revision, agreement: { ...(agreement as object), studentId: item.studentId } })}/> : <p>A aprovação exige permissões de matrículas e financeiro.</p>}
    </div>}
    {message && <p role="status">{message}</p>}
  </section>;
}
