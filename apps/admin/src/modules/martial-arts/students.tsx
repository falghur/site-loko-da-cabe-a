import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useForm } from "react-hook-form";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { AssignedPrecautions } from "./assessment-ui";
import { FormDialog, SchoolBack, SchoolSearch, SchoolTable } from "./school-ui";
import { StudentBulkActions } from "./students-bulk";
import { Feedback, Loading, PageHeading } from "../../components/ui";
import { adminRequest, type Identity, type Organization } from "../../lib/auth-api";

const statusSchema = z.enum(["active", "inactive", "suspended", "former"]);
const studentRow = z.object({
  id: z.string(), fullName: z.string(), preferredName: z.string().nullable(), status: statusSchema, revision: z.number(),
});
const pageSchema = z.object({ items: z.array(studentRow), hasNext: z.boolean(), page: z.number() });
const privateFieldSchema = z.object({ value: z.string().nullable(), revision: z.number() });
const guardian = z.object({ id: z.string(), name: z.string(), phone: z.string(), email: z.string().nullable(), revision: z.number() });
const record = z.object({
  student: z.object({
    id: z.string(), fullName: z.string(), preferredName: z.string().nullable(), dateOfBirth: z.string(),
    phone: z.string().nullable(), email: z.string().nullable(), address: z.string().nullable(),
    externalStudentIdentifier: z.string().nullable(), enrollmentDate: z.string().nullable(), status: statusSchema, revision: z.number(),
  }),
  guardians: z.array(guardian.extend({ relationship: z.string(), authorizedContact: z.boolean(), responsiblePayer: z.boolean() })),
});
type StudentFormValues = {
  fullName: string; preferredName: string; dateOfBirth: string; phone: string; email: string; address: string;
  externalStudentIdentifier: string; enrollmentDate: string; emergencyContact: string; emergencyRevision: number;
  observations: string; observationsRevision: number;
  status: "active" | "inactive" | "suspended" | "former";
};
const blankStudent: StudentFormValues = {
  fullName: "", preferredName: "", dateOfBirth: "", phone: "", email: "", address: "",
  externalStudentIdentifier: "", enrollmentDate: "", emergencyContact: "", emergencyRevision: 0,
  observations: "", observationsRevision: 0, status: "active",
};

function StudentForm({ org, user, initial, revision, onSaved, canReadEmergency, canWriteEmergency, canReadSensitive, canWriteSensitive }: {
  org: Organization; user: Identity; initial: StudentFormValues & { id?: string }; revision: number; onSaved: () => Promise<unknown>;
  canReadEmergency: boolean; canWriteEmergency: boolean; canReadSensitive: boolean; canWriteSensitive: boolean;
}) {
  const [message, setMessage] = useState("");
  const form = useForm<StudentFormValues>({ defaultValues: initial });
  const id = initial.id;
  return <form className="stock-form student-form" onSubmit={form.handleSubmit(async (value) => {
    try {
      const saved = await adminRequest(`/admin/martial-arts/${org.id}/students${id ? `/${id}` : ""}`, {
        method: id ? "PUT" : "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": user.csrf },
        body: JSON.stringify({ revision: id ? revision : 0, fullName: value.fullName, preferredName: value.preferredName || null,
          dateOfBirth: value.dateOfBirth, status: value.status,
          phone: value.phone || null, email: value.email || null, address: value.address || null,
          externalStudentIdentifier: value.externalStudentIdentifier || null, enrollmentDate: value.enrollmentDate || null }),
      });
      const studentId = id ?? z.object({ id: z.uuid() }).parse(await saved.json()).id;
      if (canWriteEmergency && (value.emergencyContact !== (initial.emergencyContact ?? "") || (!id && value.emergencyContact !== ""))) await adminRequest(`/admin/martial-arts/${org.id}/students/${studentId}/emergency-contact`, {
        method: "PUT", headers: { "Content-Type": "application/json", "X-CSRF-Token": user.csrf },
        body: JSON.stringify({ revision: initial.emergencyRevision, value: value.emergencyContact || null }),
      });
      if (canWriteSensitive && (value.observations !== (initial.observations ?? "") || (!id && value.observations !== ""))) await adminRequest(`/admin/martial-arts/${org.id}/students/${studentId}/observations`, {
        method: "PUT", headers: { "Content-Type": "application/json", "X-CSRF-Token": user.csrf },
        body: JSON.stringify({ revision: initial.observationsRevision, value: value.observations || null }),
      });
      setMessage("Dados do aluno salvos.");
      await onSaved();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Não foi possível salvar; atualize os dados e tente novamente.");
    }
  })}>
    <fieldset className="school-panel school-form-grid"><legend>Identificação</legend>
    <label>Nome completo *<input required maxLength={150} autoComplete="name" placeholder="Nome e sobrenome" {...form.register("fullName")}/></label>
    <label>Nome preferido<input maxLength={150} {...form.register("preferredName")}/></label>
    <label>Nascimento *<input required type="date" {...form.register("dateOfBirth")}/></label>
    </fieldset><fieldset className="school-panel school-form-grid"><legend>Contato e emergência</legend>
    <label>Telefone<input type="tel" maxLength={32} placeholder="(11) 99999-9999" {...form.register("phone")}/></label>
    <label>E-mail<input type="email" maxLength={254} {...form.register("email")}/></label>
    <label>Endereço<input maxLength={500} autoComplete="street-address" {...form.register("address")}/></label>
    {(canReadEmergency || canWriteEmergency) && <label>Contato de emergência (nome, vínculo e telefone)<input maxLength={300} readOnly={!canWriteEmergency} aria-describedby="student-emergency-contact-help" {...form.register("emergencyContact")}/><small id="student-emergency-contact-help">Informe somente o necessário para contato em uma emergência.</small></label>}
    </fieldset><fieldset className="school-panel school-form-grid"><legend>Registro escolar</legend>
    <label>Identificador externo<input maxLength={100} placeholder="Matrícula em outro sistema (opcional)" {...form.register("externalStudentIdentifier")}/></label>
    <label>Data de ingresso<input type="date" {...form.register("enrollmentDate")}/></label>
    {(canReadSensitive || canWriteSensitive) && <label>Observações administrativas<textarea maxLength={4000} readOnly={!canWriteSensitive} aria-describedby="student-observations-help" {...form.register("observations")}/><small id="student-observations-help">Não registre informações de saúde aqui. Use o questionário privado de avaliação.</small></label>}
    <label>Situação<select {...form.register("status")}><option value="active">Ativo</option><option value="inactive">Inativo</option><option value="suspended">Suspenso</option><option value="former">Ex-aluno</option></select></label>
    </fieldset>
    <p role="status">{message}</p>
    {org.permissions.includes("martial_arts.students.manage") && <button className="button" disabled={form.formState.isSubmitting}>{id ? "Salvar aluno" : "Criar aluno"}</button>}
  </form>;
}

function GuardianCreate({ org, user, refresh }: { org: Organization; user: Identity; refresh: () => Promise<unknown> }) {
  const form = useForm<{ name: string; phone: string; email: string }>({ defaultValues: { name: "", phone: "", email: "" } });
  const [notice, setNotice] = useState("");
  return <FormDialog title="Novo responsável"><form className="stock-form" onSubmit={form.handleSubmit(async (value) => {
    try {
      await adminRequest(`/admin/martial-arts/${org.id}/guardians`, { method: "POST", headers: { "Content-Type": "application/json", "X-CSRF-Token": user.csrf }, body: JSON.stringify({ ...value, revision: 0, email: value.email || null }) });
      form.reset(); setNotice("Responsável cadastrado. Associe-o ao aluno."); await refresh();
    } catch (error) { setNotice(error instanceof Error ? error.message : "Não foi possível salvar."); }
  })}>
    <label>Nome *<input required maxLength={150} {...form.register("name")}/></label>
    <label>Telefone com DDD *<input required type="tel" maxLength={32} placeholder="(11) 99999-9999" {...form.register("phone")}/></label>
    <label>E-mail<input type="email" maxLength={254} {...form.register("email")}/></label>
    <p role="status">{notice}</p><button className="button" disabled={form.formState.isSubmitting}>Cadastrar responsável</button>
  </form></FormDialog>;
}

const guardianPageSchema = z.object({ items: z.array(guardian), hasNext: z.boolean(), page: z.number() });
const importHistorySchema = z.object({
  items: z.array(z.object({ batchId: z.string(), actorName: z.string(), sourceFormat: z.enum(["xlsx", "csv"]).nullable(), createdAt: z.string(), completedAt: z.string().nullable(), total: z.number(), created: z.number(), updated: z.number(), skipped: z.number(), failed: z.number() })),
  hasNext: z.boolean(), page: z.number(),
});

function StudentImportHistory({ org, user }: { org: Organization; user: Identity }) {
  const [page, setPage] = useState(1);
  const history = useQuery({
    queryKey: ["school", user.id, org.id, "student-import-history", page],
    queryFn: async ({ signal }) => importHistorySchema.parse(await (await adminRequest(`/admin/martial-arts/${org.id}/students/import/history?page=${page}`, { signal })).json()),
  });
  return <section aria-labelledby="student-import-history-title">
    <h2 id="student-import-history-title">Histórico de importações</h2>
    {history.isPending ? <Loading>Carregando histórico…</Loading> : history.isError ? <Feedback title="Histórico de importações indisponível" error/> : history.data.items.length ? <>
      <SchoolTable label="Lotes de importação de alunos" columns={["Data", "Administrador", "Arquivo", "Resultado", "Lote"]}>
        {history.data.items.map((item) => <tr key={item.batchId}>
          <td>{new Date(item.createdAt).toLocaleString("pt-BR")}</td><td>{item.actorName}</td><td>{item.sourceFormat?.toUpperCase() ?? "—"}</td>
          <td>{item.created} criados, {item.updated} atualizados, {item.skipped} ignorados, {item.failed} falhas</td><td><code>{item.batchId}</code></td>
        </tr>)}
      </SchoolTable>
      <div className="stock-actions"><button type="button" disabled={page === 1} onClick={() => setPage((value) => value - 1)}>Importações anteriores</button><span>Página {page}</span><button type="button" disabled={!history.data.hasNext} onClick={() => setPage((value) => value + 1)}>Mais importações</button></div>
    </> : <p>Nenhuma importação registrada.</p>}
  </section>;
}

function GuardianLink({ org, user, studentId, refresh }: { org: Organization; user: Identity; studentId: string; refresh: () => Promise<unknown> }) {
  const [page, setPage] = useState(1);
  const [notice, setNotice] = useState("");
  const form = useForm<{ guardianId: string; relationship: string; authorizedContact: boolean; responsiblePayer: boolean }>({ defaultValues: { guardianId: "", relationship: "", authorizedContact: false, responsiblePayer: false } });
  const query = useQuery({ queryKey: ["school", user.id, org.id, "guardians", page], queryFn: async ({ signal }) => guardianPageSchema.parse(await (await adminRequest(`/admin/martial-arts/${org.id}/guardians?page=${page}`, { signal })).json()) });
  if (query.isPending) return <Loading>Carregando responsáveis…</Loading>;
  if (query.isError) return <Feedback title="Responsáveis indisponíveis" error/>;
  return <form className="stock-form" onSubmit={form.handleSubmit(async (value) => {
    try {
      await adminRequest(`/admin/martial-arts/${org.id}/students/${studentId}/guardians`, { method: "PUT", headers: { "Content-Type": "application/json", "X-CSRF-Token": user.csrf }, body: JSON.stringify(value) });
      setNotice("Vínculo atualizado."); await refresh();
    } catch (error) { setNotice(error instanceof Error ? error.message : "Não foi possível associar."); }
  })}>
    <label>Responsável *<select required {...form.register("guardianId")}><option value="">Selecione</option>{query.data.items.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.phone}</option>)}</select></label>
    <label>Vínculo *<input required maxLength={100} {...form.register("relationship")}/></label>
    <label><input type="checkbox" {...form.register("authorizedContact")}/> Autorizado para contato</label>
    <label><input type="checkbox" {...form.register("responsiblePayer")}/> Responsável pelo pagamento</label>
    <div className="stock-actions"><button type="button" disabled={page === 1} onClick={() => setPage((value) => value - 1)}>Responsáveis anteriores</button><span>Página {page}</span><button type="button" disabled={!query.data.hasNext} onClick={() => setPage((value) => value + 1)}>Mais responsáveis</button></div>
    <p role="status">{notice}</p><button className="button">Associar responsável</button>
  </form>;
}

export function StudentsPage({ org, user }: { org: Organization; user: Identity }) {
  const { studentId: selected } = useParams();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const client = useQueryClient();
  const root = `/admin/martial-arts/${org.id}`;
  const list = useQuery({
    queryKey: ["school", user.id, org.id, "students", page, search], enabled: !selected,
    queryFn: async ({ signal }) => pageSchema.parse(await (await adminRequest(`${root}/students?${new URLSearchParams({ page: String(page), ...(search ? { search } : {}) })}`, { signal })).json()),
  });
  const detail = useQuery({
    queryKey: ["school", user.id, org.id, "student", selected], enabled: z.uuid().safeParse(selected).success,
    queryFn: async ({ signal }) => record.parse(await (await adminRequest(`${root}/students/${selected}`, { signal })).json()),
  });
  const canReadEmergency = org.permissions.includes("martial_arts.students.read") && org.permissions.includes("martial_arts.guardians.read");
  const canWriteEmergency = canReadEmergency && org.permissions.includes("martial_arts.students.manage") && org.permissions.includes("martial_arts.guardians.manage");
  const canReadSensitive = org.permissions.includes("martial_arts.students.sensitive.read");
  const canWriteSensitive = canReadSensitive && org.permissions.includes("martial_arts.students.sensitive.manage");
  const emergency = useQuery({
    queryKey: ["school", user.id, org.id, "student-emergency", selected], enabled: z.uuid().safeParse(selected).success && canReadEmergency,
    queryFn: async ({ signal }) => privateFieldSchema.parse(await (await adminRequest(`${root}/students/${selected}/emergency-contact`, { signal })).json()),
  });
  const observations = useQuery({
    queryKey: ["school", user.id, org.id, "student-observations", selected], enabled: z.uuid().safeParse(selected).success && canReadSensitive,
    queryFn: async ({ signal }) => privateFieldSchema.parse(await (await adminRequest(`${root}/students/${selected}/observations`, { signal })).json()),
  });
  const refresh = async () => {
    await client.invalidateQueries({ queryKey: ["school", user.id, org.id, "students"] });
    await client.invalidateQueries({ queryKey: ["school", user.id, org.id, "guardians"] });
    if (selected) await Promise.all([
      client.invalidateQueries({ queryKey: ["school", user.id, org.id, "student", selected] }),
      client.invalidateQueries({ queryKey: ["school", user.id, org.id, "student-emergency", selected] }),
      client.invalidateQueries({ queryKey: ["school", user.id, org.id, "student-observations", selected] }),
    ]);
  };
  const toggle = (id: string, checked: boolean) => setSelectedIds((current) => {
    if (checked) return current.includes(id) || current.length >= 50 ? current : [...current, id];
    return current.filter((value) => value !== id);
  });

  const assignedPrecautions = org.permissions.includes("martial_arts.assessments.assigned.read");
  return <div className="school-page stock-page">
    <PageHeading title={selected && detail.data ? detail.data.student.fullName : "Alunos e responsáveis"}
      description={selected ? "Ficha do aluno" : "Cadastro, responsáveis e inscrições da escola."} />
    {selected ? <>
      <SchoolBack to="/martial-arts/students">Voltar aos alunos</SchoolBack>
      {!z.uuid().safeParse(selected).success ? <Feedback title="Aluno não encontrado" error/> : detail.isPending ? <Loading>Carregando ficha…</Loading> : detail.isError ? <Feedback title="Ficha indisponível" error/> : <>
        <nav className="school-section-links" aria-label="Seções da ficha">
          <a className="button" href="#dados-do-aluno">Dados pessoais</a>
          <a className="button" href="#responsaveis">Responsáveis</a>
          {assignedPrecautions && <a className="button" href="#orientacoes">Orientações autorizadas</a>}
          {org.permissions.includes("martial_arts.charges.read") && <Link className="button" to={`/martial-arts/finance?aluno=${selected}`}>Cobranças do aluno</Link>}
        </nav>
        {assignedPrecautions && <section id="orientacoes" className="school-panel"><AssignedPrecautions key={selected} org={org} user={user} subject="students" id={selected}/></section>}
        <section id="dados-do-aluno" className="school-panel"><h2>Dados pessoais</h2>
        {canReadEmergency && emergency.isPending ? <Loading>Carregando contato de emergência…</Loading> : emergency.isError ? <Feedback title="Contato de emergência indisponível" error/> : null}
        {canReadSensitive && observations.isPending ? <Loading>Carregando observações privadas…</Loading> : observations.isError ? <Feedback title="Observações privadas indisponíveis" error/> : null}
        {(!canReadEmergency || emergency.isSuccess) && (!canReadSensitive || observations.isSuccess) && <StudentForm key={`${selected}:${detail.data.student.revision}:${emergency.data?.revision??0}:${observations.data?.revision??0}`} org={org} user={user} initial={{
          id: detail.data.student.id, fullName: detail.data.student.fullName, preferredName: detail.data.student.preferredName ?? "",
          dateOfBirth: detail.data.student.dateOfBirth.slice(0, 10), phone: detail.data.student.phone ?? "", email: detail.data.student.email ?? "",
          address: detail.data.student.address ?? "", externalStudentIdentifier: detail.data.student.externalStudentIdentifier ?? "",
          enrollmentDate: detail.data.student.enrollmentDate?.slice(0, 10) ?? "", emergencyContact: emergency.data?.value ?? "",
          emergencyRevision: emergency.data?.revision ?? 0, observations: observations.data?.value ?? "", observationsRevision: observations.data?.revision ?? 0,
          status: detail.data.student.status,
        }} revision={detail.data.student.revision} onSaved={refresh} canReadEmergency={canReadEmergency} canWriteEmergency={canWriteEmergency} canReadSensitive={canReadSensitive} canWriteSensitive={canWriteSensitive}/>}
        </section>
        <section id="responsaveis" className="school-panel"><h2>Responsáveis vinculados</h2>
        {detail.data.guardians.length ? <ul>{detail.data.guardians.map((item) => <li key={item.id}>{item.name} · {item.relationship} · {item.phone}{item.authorizedContact ? " · autorizado para contato" : " · sem autorização de contato"}{item.responsiblePayer ? " · responsável pelo pagamento" : ""}</li>)}</ul> : <p>Nenhum responsável vinculado.</p>}
        {org.permissions.includes("martial_arts.guardians.manage") && <><GuardianCreate org={org} user={user} refresh={refresh}/><GuardianLink org={org} user={user} studentId={selected} refresh={refresh}/></>}
        </section>
      </>}
    </> : <>
      <div className="stock-actions">
        {org.permissions.includes("martial_arts.students.manage") && <FormDialog title="Novo aluno"><StudentForm org={org} user={user} initial={blankStudent} revision={0} onSaved={async () => { await refresh(); setPage(1); }} canReadEmergency={canReadEmergency} canWriteEmergency={canWriteEmergency} canReadSensitive={canReadSensitive} canWriteSensitive={canWriteSensitive}/></FormDialog>}
        {org.permissions.includes("martial_arts.students.manage") && <Link className="button" to="/martial-arts/students/import">Importar alunos</Link>}
        {org.permissions.includes("martial_arts.students.read") && <Link className="button" to="/martial-arts/students/registrations">Inscrições recebidas</Link>}
      </div>
      <SchoolSearch value={search} onChange={(value) => { setSearch(value); setPage(1); }}/>
      {list.isPending ? <Loading>Carregando alunos…</Loading> : list.isError ? <Feedback title="Alunos indisponíveis" error/> : <>
        {list.data.items.length ? <>
          <SchoolTable label="Alunos cadastrados" columns={["Selecionar", "Nome completo", "Nome preferido", "Situação", "Ações"]}>
            {list.data.items.map((item) => <tr key={item.id}>
              <td><input type="checkbox" aria-label={`Selecionar ${item.fullName}`} checked={selectedIds.includes(item.id)} onChange={(event) => toggle(item.id, event.target.checked)}/></td>
              <td>{item.fullName}</td><td>{item.preferredName || "—"}</td>
              <td><span className="stock-badge">{{ active: "Ativo", inactive: "Inativo", suspended: "Suspenso", former: "Ex-aluno" }[item.status]}</span></td>
              <td><Link className="button" to={`/martial-arts/students/${item.id}`} aria-label={`Abrir ficha de ${item.fullName}`}>Abrir ficha</Link></td>
            </tr>)}
          </SchoolTable>
          <p aria-live="polite">{selectedIds.length} aluno(s) selecionado(s). O limite por operação é 50.</p>
          {selectedIds.length > 0 && <StudentBulkActions org={org} user={user} studentIds={selectedIds} onCompleted={() => setSelectedIds([])}/>}
        </> : <p>Nenhum aluno cadastrado.</p>}
        <div className="stock-actions"><button disabled={page === 1} onClick={() => setPage((value) => value - 1)}>Anterior</button><span>Página {page}</span><button disabled={!list.data.hasNext} onClick={() => setPage((value) => value + 1)}>Próxima</button></div>
      </>}
      <StudentImportHistory org={org} user={user}/>
    </>}
  </div>;
}
