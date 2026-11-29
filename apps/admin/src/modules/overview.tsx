import { Link } from "react-router-dom";
import { Feedback, Panel } from "../components/ui";
import type { Organization } from "../lib/auth-api";
import type { AdminModule } from "./module";

export function ModuleOverview({ module, organization }: { module: AdminModule; organization: Organization | null }) {
  if (!organization || !module.allows(organization)) {
    return <Feedback title="Acesso negado" error>
      <p>O vínculo ativo não concede acesso ao módulo {module.name}.</p>
      <Link to="/">Voltar à visão geral</Link>
    </Feedback>;
  }
  return <Panel>
    <h1>{module.name}</h1>
    <p>{organization.name}</p>
    <p>{module.availability}</p>
  </Panel>;
}
