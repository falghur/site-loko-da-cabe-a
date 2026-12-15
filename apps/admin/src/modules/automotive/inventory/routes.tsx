import { InventoryDashboard } from "./dashboard";
import { ArrowUpRight } from "lucide-react";
import { navigationGroups } from "../../../app/navigation-groups";
import "./automotive.css";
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
import { RadarPage } from "./radar";
import { CrossPromotionSettings, TestimonialManager, VideoManager } from "../../video-manager";
import { ArrivalsPage, VisitsPage } from "./commercial";

const root = "/automotive";
export function InventoryRoutes({ user, organization, setDirty }: { user: Identity; organization: Organization | null; setDirty: (dirty: boolean) => void }) {
  const denied = <Feedback title="Acesso negado" error><p>O vínculo ativo não permite abrir esta página.</p><Link to="/">Voltar ao início</Link></Feedback>;
  const links = inventoryLinks(organization);
  if (!organization?.automotiveAccess) return denied;
  const read = can(organization, "vehicles.read");
  const create = can(organization, "vehicles.create");
  return <InventoryContext.Provider value={{ user, organization, setDirty }}>
    <Routes>
      <Route index element={links.length ? <div className="stock-page">
        <header className="admin-page-heading"><div><h1>Gestão de veículos</h1><p>{organization.name}</p></div></header>
        {read && <InventoryDashboard userId={user.id} orgId={organization.id}/>}
        <div className="module-directory">
          {navigationGroups(root, links).map(({ name, Icon, entries }) =>
            <section key={name} className="panel">
              <h2><Icon size={20} aria-hidden="true"/>{name}</h2>
              {entries.map(entry => <Link to={entry.path} key={entry.path}>
                {name === entry.name ? "Abrir " + entry.name.toLocaleLowerCase("pt-BR") : entry.name}<ArrowUpRight size={16} aria-hidden="true"/>
              </Link>)}
            </section>)}
        </div>
      </div>
        : <ModuleOverview module={automotive} organization={organization} />} />
      <Route path="vehicles" element={read ? <InventoryList /> : denied} />
      <Route path="vehicles/new" element={create ? <VehicleForm key="new" /> : denied} />
      <Route path="vehicles/:id" element={read ? <VehicleRoute /> : denied} />
      <Route path="vehicles/:id/duplicate" element={read && create ? <VehicleRoute duplicate /> : denied} />
      <Route path="vehicles/:id/edit" element={read && can(organization, "vehicles.update") ? <VehicleRoute edit /> : denied} />
      <Route path="settings" element={can(organization, "settings.read") || can(organization, "settings.manage") ? <CommercialSettingsPage /> : denied} />
      <Route path="leads" element={can(organization, "leads.read") ? <LeadsPage /> : denied} />
      <Route path="radar" element={can(organization, "leads.read") ? <RadarPage /> : denied} />
      <Route path="leads/:id" element={can(organization, "leads.read") ? <LeadDetailPage /> : denied} />
      <Route path="videos" element={can(organization, "videos.read") || can(organization, "videos.manage")
        ? <VideoManager business="automotive" organization={organization} user={user} canManage={can(organization, "videos.manage")} /> : denied} />
      <Route path="testimonials" element={can(organization, "testimonials.read") || can(organization, "testimonials.manage")
        ? <TestimonialManager organization={organization} user={user} canManage={can(organization, "testimonials.manage")} /> : denied} />
      <Route path="cross-promotion" element={can(organization, "settings.read") || can(organization, "settings.manage")
        ? <CrossPromotionSettings business="automotive" organization={organization} user={user} canManage={can(organization, "settings.manage")} /> : denied} />
      <Route path="arrivals" element={can(organization, "arrivals.read") || can(organization, "arrivals.manage") ? <ArrivalsPage user={user} /> : denied} />
      <Route path="visits" element={can(organization, "visits.read") || can(organization, "visits.manage") ? <VisitsPage user={user} /> : denied} />
      {kinds.map((kind) => <Route key={kind} path={`catalog/${kind}`}
        element={can(organization, "catalog.read") ? <CatalogPage key={kind} kind={kind} /> : denied} />)}
      <Route path="*" element={<Feedback title="Página não encontrada"><Link to={root}>Voltar a Automotive</Link></Feedback>} />
    </Routes>
  </InventoryContext.Provider>;
}
