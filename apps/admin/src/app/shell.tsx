import * as Dropdown from "@radix-ui/react-dropdown-menu";
import { ChevronDown, LayoutDashboard, LogOut, Menu, Moon, PanelLeft, Sun, Users, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { Button } from "../components/ui";
import type { Identity, Organization } from "../lib/auth-api";
import type { AdminModule } from "../modules/module";

export function Shell({ user, choices, modules, inventory, school, busy, onSelect, onLogout, children }: {
  user: Identity; choices: { company: Organization; module: AdminModule }[]; modules: AdminModule[]; inventory: { name: string; path: string }[]; school: { name: string; path: string }[]; busy: boolean;
  onSelect: (id: string) => void; onLogout: () => void; children: ReactNode;
}) {
  const drawer = useRef<HTMLDialogElement>(null);
  const main = useRef<HTMLElement>(null);
  const location = useLocation();
  const previousPath = useRef(location.pathname);
  const [collapsed, setCollapsed] = useState(false);
  const [closedModule, setClosedModule] = useState<string | null>(null);
  useEffect(() => setClosedModule(null), [user.organization?.id]);
  const [dark, setDark] = useState(() => localStorage.getItem("admin-theme") === "dark");

  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    localStorage.setItem("admin-theme", dark ? "dark" : "light");
  }, [dark]);

  useEffect(() => {
    if (previousPath.current === location.pathname) return;
    previousPath.current = location.pathname;
    main.current?.focus();
  }, [location.pathname]);

  const activeModule = modules.find(({ path }) => location.pathname === path || location.pathname.startsWith(path + "/"));
  const activeInventory = inventory.find(({ path }) => location.pathname === path || location.pathname.startsWith(path + "/"));
  const wideContent = location.pathname === "/automotive" || location.pathname.startsWith("/automotive/") || location.pathname.startsWith("/martial-arts/");
  const inventoryLeaf = location.pathname.endsWith("/duplicate") ? "Duplicar veículo"
    : location.pathname.endsWith("/edit") ? "Editar veículo"
    : location.pathname.endsWith("/new") ? "Novo veículo"
      : location.pathname.startsWith("/automotive/vehicles/") ? "Ficha do veículo"
        : location.pathname.startsWith("/automotive/leads/") ? "Interessado" : undefined;
  const collapsedTitle = collapsed ? "Expandir navegação" : "Recolher navegação";
  const navigation = (close?: () => void) => (
    <nav aria-label="Navegação principal" className="navigation">
      <NavLink to="/" end onClick={close} title="Visão geral"><LayoutDashboard size={19} /><span>Visão geral</span></NavLink>
      {user.platformAdmin && <NavLink to="/usuarios" onClick={close} title="Usuários e acessos"><Users size={19} /><span>Usuários e acessos</span></NavLink>}
      {choices.map(({ company, module: { path, name, icon: Icon } }) => {
        const selected = user.organization?.id === company.id;
        const expanded = selected && closedModule !== company.id;
        const pages = path === "/automotive" ? inventory : school;
        const label = choices.filter(({ module }) => module.path === path).length > 1 ? `${name} · ${company.name}` : name;
        return <div key={company.id}>
          <button type="button" className="module-toggle" data-active={selected} title={label} aria-expanded={expanded && (!collapsed || !!close)} disabled={busy}
            onClick={() => {
              if (!selected) { onSelect(company.id); close?.(); return; }
              if (collapsed && !close) { setCollapsed(false); setClosedModule(null); return; }
              setClosedModule(expanded ? company.id : null);
            }}>
            <Icon size={19} aria-hidden="true" /><span>{label}</span><ChevronDown className="module-chevron" size={15} aria-hidden="true" />
          </button>
          {expanded && (!collapsed || !!close) && <div className="inventory-navigation">
            <NavLink to={path} end onClick={close}><span>Visão do módulo</span></NavLink>
            {pages.map((entry) => <NavLink key={entry.path} to={entry.path} onClick={close} title={entry.name}>
              <span>{entry.name}</span></NavLink>)}
          </div>}
        </div>;
      })}
    </nav>
  );

  function closeDrawer() {
    drawer.current?.close();
    requestAnimationFrame(() => main.current?.focus());
  }

  return (
    <div className={collapsed ? "shell collapsed" : "shell"}>
      <a href="#conteudo" className="skip-link">Pular para o conteúdo</a>
      <aside className="sidebar">
        <div className="brand"><span className="brand-mark"><LayoutDashboard size={19} /></span><strong>Administração</strong></div>
        {navigation()}
      </aside>
      <dialog ref={drawer} className="drawer" aria-labelledby="drawer-title" onClick={(event) => {
        if (event.target === event.currentTarget) drawer.current?.close();
      }}>
        <div className="drawer-content">
          <div className="drawer-heading"><strong id="drawer-title">Navegação</strong>
            <Button className="icon-button" aria-label="Fechar navegação" onClick={() => drawer.current?.close()}><X size={20} /></Button>
          </div>
          {navigation(closeDrawer)}
        </div>
      </dialog>
      <div className="shell-main">
        <header className="toolbar">
          <div className="toolbar-context">
            <Button className="icon-button mobile-trigger" aria-label="Abrir navegação" aria-haspopup="dialog"
              onClick={() => drawer.current?.showModal()}><Menu size={20} /></Button>
            <Button className="icon-button desktop-trigger" aria-label={collapsedTitle} aria-pressed={collapsed}
              onClick={() => setCollapsed(!collapsed)}><PanelLeft size={20} /></Button>
          </div>
          <div className="toolbar-actions">
            <Button className="icon-button" aria-label={dark ? "Usar tema claro" : "Usar tema escuro"}
              onClick={() => setDark(!dark)}>{dark ? <Sun size={19} /> : <Moon size={19} />}</Button>
            <Dropdown.Root>
              <Dropdown.Trigger asChild>
                <Button className="account-trigger" aria-label="Menu da conta">
                  <span className="avatar" aria-hidden="true">{user.name.trim().slice(0, 1).toUpperCase()}</span>
                  <span className="toolbar-account-name">{user.name}</span>
                  <ChevronDown size={14} />
                </Button>
              </Dropdown.Trigger>
              <Dropdown.Portal>
                <Dropdown.Content className="account-menu" align="end" sideOffset={8}>
                  <Dropdown.Label className="account-label"><strong>{user.name}</strong><span>{user.email}</span></Dropdown.Label>
                  <Dropdown.Separator className="menu-separator" />
                  <Dropdown.Item className="menu-item" disabled={busy} onSelect={onLogout}><LogOut size={16} /> Sair</Dropdown.Item>
                </Dropdown.Content>
              </Dropdown.Portal>
            </Dropdown.Root>
          </div>
        </header>
        <main ref={main} id="conteudo" tabIndex={-1} className={wideContent ? "content content-wide" : "content"}>
          {!busy && activeModule &&
            <nav className="breadcrumb" aria-label="Localização"><NavLink to="/">Visão geral</NavLink><span aria-hidden="true">/</span>{activeInventory || inventoryLeaf ? <NavLink to={activeModule.path}>{activeModule.name}</NavLink> : <span aria-current="page">{activeModule.name}</span>}
              {activeInventory && <><span aria-hidden="true">/</span>{inventoryLeaf && activeInventory.name !== inventoryLeaf
                ? <NavLink to={activeInventory.path}>{activeInventory.name}</NavLink> : <span aria-current="page">{activeInventory.name}</span>}</>}
              {inventoryLeaf && activeInventory?.name !== inventoryLeaf && <><span aria-hidden="true">/</span><span aria-current="page">{inventoryLeaf}</span></>}
            </nav>}
          {children}
        </main>
      </div>
    </div>
  );
}
