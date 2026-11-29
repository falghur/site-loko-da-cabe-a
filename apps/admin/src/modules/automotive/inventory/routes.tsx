import { Link, Route, Routes } from "react-router-dom";
import { Feedback } from "../../../components/ui";
import type { Identity, Organization } from "../../../lib/auth-api";
import { automotive } from "../module";
import { ModuleOverview } from "../../overview";
import { CatalogPage } from "./catalog";
import { can, inventoryLinks, kinds } from "./navigation";
import { InventoryContext } from "./context";
import { VehicleRoute } from "./detail";
import { VehicleForm } from "./form";
import { InventoryList } from "./list";
import { CommercialSettingsPage } from "./settings";
import { LeadsPage, LeadDetailPage } from "./leads";

const root = "/automotive";
export function InventoryRoutes({ user, organization, setDirty }: { user: Identity; organization: Organization | null; setDirty: (dirty: boolean) => void }) {
  const denied = <Feedback title="Acesso negado" error><p>O vínculo ativo não permite abrir esta página.</p><Link to="/">Voltar à visão geral</Link></Feedback>;
  const links = inventoryLinks(organization);
  if (!organization?.automotiveAccess) return denied;
  const read = can(organization, "vehicles.read");
  const create = can(organization, "vehicles.create");
  return <InventoryContext.Provider value={{ user, organization, setDirty }}>
    <Routes>
      <Route index element={links.length ? <div className="stock-page"><h1>Automotive</h1><p>{organization.name}</p>
        <div className="stock-actions">{links.map(({ path, name }) => <Link className="button" to={path} key={path}>{name}</Link>)}</div></div>
        : <ModuleOverview module={automotive} organization={organization} />} />
      <Route path="vehicles" element={read ? <InventoryList /> : denied} />
      <Route path="vehicles/new" element={create ? <VehicleForm key="new" /> : denied} />
      <Route path="vehicles/:id" element={read ? <VehicleRoute /> : denied} />
      <Route path="vehicles/:id/duplicate" element={read && create ? <VehicleRoute duplicate /> : denied} />
      <Route path="vehicles/:id/edit" element={read && can(organization, "vehicles.update") ? <VehicleRoute edit /> : denied} />
      <Route path="settings" element={can(organization, "settings.read") || can(organization, "settings.manage") ? <CommercialSettingsPage /> : denied} />
      <Route path="leads" element={can(organization, "leads.read") ? <LeadsPage /> : denied} />
      <Route path="leads/:id" element={can(organization, "leads.read") ? <LeadDetailPage /> : denied} />
      {kinds.map((kind) => <Route key={kind} path={`catalog/${kind}`}
        element={can(organization, "catalog.read") ? <CatalogPage key={kind} kind={kind} /> : denied} />)}
      <Route path="*" element={<Feedback title="Página não encontrada"><Link to={root}>Voltar a Automotive</Link></Feedback>} />
    </Routes>
  </InventoryContext.Provider>;
}
