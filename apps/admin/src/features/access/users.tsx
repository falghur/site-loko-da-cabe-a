import { Modal } from "../../components/modal";
import { useState, type FormEvent } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { Button, Feedback, Loading } from "../../components/ui";
import { adminRequest, type Identity } from "../../lib/auth-api";

const dataSchema = z.object({
  organizations: z.array(z.object({ id: z.uuid(), name: z.string(), kind: z.enum(["automotive", "martial_arts"]) })),
  organizationId: z.uuid().nullable(),
  roles: z.array(z.string()),
  items: z.array(z.object({
    id: z.uuid(), name: z.string(), email: z.string(), role: z.string(), active: z.boolean(), manageable: z.boolean(),
  })),
  hasMore: z.boolean(),
});

const roleLabels: Record<string, string> = {
  automotive_inventory_reader: "Automotive · Consulta",
  automotive_inventory_manager: "Automotive · Gestão de estoque",
  automotive_inventory_supervisor: "Automotive · Supervisão de estoque",
  automotive_owner: "Automotive · Administração completa",
  automotive_vehicle_registrar: "Automotive · Cadastro de veículos",
  automotive_instagram_editor: "Automotive · Links do Instagram",
  martial_arts_owner: "Martial Arts · Gestão da escola",
  martial_arts_staff: "Martial Arts · Equipe administrativa",
  martial_arts_instructor: "Martial Arts · Instrutor",
  martial_arts_finance: "Martial Arts · Financeiro",
};

function RoleOptions({ roles }: { roles: string[] }) {
  return <>{roles.map((role) => <option key={role} value={role}>{roleLabels[role] ?? role}</option>)}</>;
}

export function ManagedUsers({ user }: { user: Identity }) {
  const [organizationId, setOrganizationId] = useState("");
  const [page, setPage] = useState(1);
  const [editor, setEditor] = useState<string | null>(null);
  const [mode, setMode] = useState<"created" | "linked">("created");
  const [notice, setNotice] = useState("");
  const data = useQuery({
    queryKey: ["managed-users", user.id, organizationId, page],
    queryFn: async ({ signal }) => {
      const query = new URLSearchParams({ page: String(page) });
      if (organizationId) query.set("organizationId", organizationId);
      const response = await adminRequest(`/auth/managed-users?${query}`, { signal });
      return dataSchema.parse(await response.json());
    },
  });
  const mutation = useMutation({
    mutationFn: async (body: object) => {
      const payload = JSON.stringify(body);
      if ("password" in body) body.password = "";
      await adminRequest("/auth/managed-users/change", {
        method: "POST", body: payload,
        headers: { "Content-Type": "application/json", "X-CSRF-Token": user.csrf },
      });
    },
    onSuccess: async () => {
      await data.refetch();
      setEditor(null); setNotice("Acesso atualizado.");
    },
  });
  function save(event: FormEvent<HTMLFormElement>, userId?: string) {
    event.preventDefault();
    if (!data.data?.organizationId || mutation.isPending) return;
    setNotice("");
    const form = event.currentTarget;
    const fields = new FormData(form);
    const scope = { organizationId: data.data.organizationId, role: fields.get("role") };
    if (userId) {
      mutation.mutate({ ...scope, action: "changed", userId, active: fields.get("active") === "on" });
    } else {
      const email = fields.get("email");
      const body = mode === "created"
        ? { ...scope, action: mode, email, name: fields.get("name"), password: fields.get("password") }
        : { ...scope, action: mode, email };
      const password = form.elements.namedItem("password");
      if (password instanceof HTMLInputElement) password.value = "";
      mutation.mutate(body);
    }
  }

  if (data.isPending) return <Loading>Carregando usuários…</Loading>;
  if (data.isError) return <Feedback title="Não foi possível carregar os usuários" error>
    <Button onClick={() => void data.refetch()}>Tentar novamente</Button>
  </Feedback>;

  const { organizations, roles, items, hasMore } = data.data;
  return <div className="stock-page access-management">
    <header className="stock-header"><div><h1>Usuários e acessos</h1><p>Crie contas e escolha o que cada pessoa pode fazer em cada empresa.</p></div></header>
    {!organizations.length ? <p>Nenhuma empresa cadastrada.</p> : <>
      <label className="field">Empresa<select value={data.data.organizationId ?? ""} disabled={mutation.isPending} onChange={(event) => {
        setOrganizationId(event.target.value); setPage(1); setNotice(""); mutation.reset();
      }}>
        {organizations.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
      </select></label>
      <div><Button className="primary" disabled={!roles.length} onClick={() => { mutation.reset(); setEditor("create"); }}>Conceder acesso</Button></div>
      {editor === "create" && <Modal drawer title="Conceder acesso" busy={mutation.isPending} close={() => setEditor(null)}>
        {mutation.isError && <p role="alert">{mutation.error.message}</p>}
        <form className="stock-fields" key={data.data.organizationId} onSubmit={(event) => save(event)}>
          <label className="field">Tipo de acesso<select value={mode} onChange={(event) => setMode(event.target.value === "linked" ? "linked" : "created")}>
            <option value="created">Criar conta</option><option value="linked">Vincular conta existente</option>
          </select></label>
          {mode === "created" && <label className="field">Nome<input className="input" name="name" required maxLength={120} /></label>}
          <label className="field">E-mail<input className="input" type="email" name="email" required maxLength={254} /></label>
          {mode === "created" && <label className="field">Senha inicial<input className="input" name="password" type="password"
            required minLength={14} maxLength={1024} autoComplete="new-password" /></label>}
          <label className="field">Perfil<select name="role" required defaultValue=""><option value="" disabled>Selecione</option><RoleOptions roles={roles} /></select></label>
          <div className="stock-actions stock-wide"><Button className="primary" type="submit" disabled={!roles.length || mutation.isPending}>Conceder acesso</Button></div>
        </form>
      </Modal>}
        {!roles.length && <p>Nenhum perfil disponível para esta empresa. Provisione um perfil pela CLI.</p>}
      {notice && <p role="status">{notice}</p>}
      {!editor && mutation.isError && <p className="error" role="alert">{mutation.error instanceof Error ? mutation.error.message : "Não foi possível salvar."}</p>}
      <section className="stock-section"><h2>Contas vinculadas</h2>
        {!items.length && <p>Nenhuma conta vinculada a esta empresa.</p>}
        <ul className="stock-catalog">{items.map((entry) => <li key={entry.id}>
          <strong>{entry.name}</strong><p>{entry.email}</p>
          {entry.manageable ? <>
          <Button onClick={() => { mutation.reset(); setEditor(entry.id); }}>Editar acesso</Button>
          {editor === entry.id && <Modal drawer title="Editar acesso" busy={mutation.isPending} close={() => setEditor(null)}>
          {mutation.isError && <p role="alert">{mutation.error.message}</p>}
          <form key={`${entry.role}/${entry.active}`} className="stock-fields" onSubmit={(event) => save(event, entry.id)}>
            <label className="field">Perfil de {entry.name}<select name="role" defaultValue={entry.role}>
              {!roles.includes(entry.role) && <option value={entry.role} disabled>{entry.role}</option>}
              <RoleOptions roles={roles} />
            </select></label>
            <label className="stock-check"><input type="checkbox" name="active" defaultChecked={entry.active} /> Acesso ativo</label>
            <Button type="submit" disabled={mutation.isPending || !roles.length}>Salvar acesso</Button>
          </form></Modal>}</> : <p>Administrador da plataforma. Acesso gerenciado pela CLI.</p>}
        </li>)}</ul>
        <div className="stock-actions">
          <Button disabled={page === 1 || mutation.isPending} onClick={() => setPage(page - 1)}>Página anterior</Button>
          <span>Página {page}</span>
          <Button disabled={!hasMore || mutation.isPending} onClick={() => setPage(page + 1)}>Próxima página</Button>
        </div>
      </section>
    </>}
  </div>;
}
