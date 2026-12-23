import {SchoolSearch} from "./school-search";
import { Notifications } from "./notifications";
import * as Dropdown from "@radix-ui/react-dropdown-menu";
import { ChevronDown, LayoutDashboard, LogOut, Menu, Moon, Search, PanelLeft, Sun, Users, X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { SchoolMenu, SchoolTabs } from "../modules/martial-arts/areas";
import { Link, NavLink, useLocation } from "react-router-dom";
import { mobileShortcuts, navigationGroups, searchKey } from "./navigation-groups";
import { Button } from "../components/ui";
import type { Identity, Organization } from "../lib/auth-api";
import type { AdminModule } from "../modules/module";
import { organizationBrand } from "./organization-branding";

export function Shell({ user, choices, modules, inventory, school, busy, onSelect, onLogout, children }: {
  user: Identity; choices: { company: Organization; module: AdminModule }[]; modules: AdminModule[]; inventory: { name: string; path: string }[]; school: { name: string; path: string }[]; busy: boolean;
  onSelect: (id: string) => void; onLogout: () => void; children: ReactNode;
}) {
  const drawer = useRef<HTMLDialogElement>(null);
  const main = useRef<HTMLElement>(null);
  const location = useLocation();
  const [query, setQuery] = useState("");
  const filter = searchKey(query);
  const previousPath = useRef(location.pathname);
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem("admin-sidebar") === "collapsed");
  const [groupPreferences, setGroupPreferences] = useState<Record<string, boolean>>(() => {
    try {
      const stored: unknown = JSON.parse(localStorage.getItem("admin-navigation-groups") ?? "{}");
      return Object.fromEntries(Object.entries(stored && typeof stored === "object" ? stored : {})
        .filter(([, value]) => typeof value === "boolean"));
    } catch { return {}; }
  });
  useEffect(() => localStorage.setItem("admin-sidebar", collapsed ? "collapsed" : "expanded"), [collapsed]);
  useEffect(() => localStorage.setItem("admin-navigation-groups", JSON.stringify(groupPreferences)), [groupPreferences]);
  const business = user.organization?.kind;
  useLayoutEffect(() => {
    if (business) document.documentElement.dataset.adminBusiness = business;
    else delete document.documentElement.dataset.adminBusiness;
    return () => { delete document.documentElement.dataset.adminBusiness; };
  }, [business]);
  const [dark, setDark] = useState(() => localStorage.getItem("admin-theme") === "dark");
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    localStorage.setItem("admin-theme", dark ? "dark" : "light");
  }, [dark]);

  useEffect(() => {
    if (previousPath.current === location.pathname) return;
    previousPath.current = location.pathname;
    if (drawer.current?.open) drawer.current.close();
    main.current?.focus();
  }, [location.pathname]);

  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 768px)");
    const resetMenu = () => {
      drawer.current?.close();
      setQuery("");
    };
    desktop.addEventListener("change", resetMenu);
    return () => desktop.removeEventListener("change", resetMenu);
  }, []);
  useEffect(() => setQuery(""), [user.organization?.id, location.pathname, collapsed]);

  const activeModule = modules.find(({ path }) => location.pathname === path || location.pathname.startsWith(path + "/"));
  const selected = choices.find(({ company }) => company.id === user.organization?.id);
  const moduleLabel = (module: AdminModule) => module.path === "/automotive" ? "Veículos" : "Artes marciais";
  const selectedBrand = organizationBrand(selected?.company.name, dark ? "dark" : "light");
  const pages = selected ? (business === "automotive" ? inventory : school) : [];
  const shortcuts = mobileShortcuts(pages);
  const groups = selected ? navigationGroups(selected.module.path, pages) : [];
  const links = [
    ...(selected ? [{ name: "Início", path: selected.module.path, Icon: LayoutDashboard }] : []),
    ...(user.platformAdmin && business !== "martial_arts" ? [{ name: "Usuários e acessos", path: "/usuarios", Icon: Users }] : []),
  ];
  const results = filter ? [
    ...links.filter(item => searchKey(item.name).includes(filter)),
    ...groups.flatMap(({ name, Icon, entries }) => entries
      .filter(entry => searchKey(name + " " + entry.name).includes(filter))
      .map(entry => ({ ...entry, Icon }))),
  ] : [];
  const activePage = pages.filter(({ path }) => location.pathname === path || location.pathname.startsWith(path + "/"))
    .sort((a, b) => b.path.length - a.path.length)[0];
  const inventoryLeaf = business !== "automotive" ? undefined : location.pathname.endsWith("/duplicate") ? "Duplicar veículo"
    : location.pathname.endsWith("/edit") ? "Editar veículo"
    : location.pathname.endsWith("/new") ? "Novo veículo"
      : location.pathname.startsWith("/automotive/vehicles/") ? "Ficha do veículo"
        : location.pathname.startsWith("/automotive/leads/") ? "Interessado" : undefined;
  const collapsedTitle = collapsed ? "Expandir navegação" : "Recolher navegação";
  const navigation = (close?: () => void) => (
    <nav aria-label="Navegação principal" className="navigation">
      {(close || !collapsed) && <label className="menu-search">
        <Search size={17} aria-hidden="true"/>
        <input type="search" value={query} placeholder="Buscar no menu" aria-label="Buscar no menu"
          onChange={event => setQuery(event.target.value)}/>
      </label>}
      {selected && business === "martial_arts" ?
        <SchoolMenu pages={school} filter={filter} close={()=>{setQuery("");close?.()}}/> : <>
      {filter && !results.length && <p className="menu-empty" role="status">Nenhuma página encontrada.</p>}
      {(filter ? results : links).map(({ name, path, Icon }) =>
        <NavLink key={path} to={path} end onClick={() => { setQuery(""); close?.(); }} title={name}>
          <Icon size={19} aria-hidden="true"/><span>{name}</span>
        </NavLink>)}
      {selected && !filter && <>
        {groups.length > 0 && <span className="menu-heading">Gestão de veículos</span>}
        {groups.map(({ name, Icon, entries }) => {
          const key = selected.company.id + ":" + name;
          const containsRoute = entries.some(({ path }) => location.pathname === path || location.pathname.startsWith(path + "/"));
          const open = (!collapsed || !!close) && (groupPreferences[key] ?? containsRoute);
          return <div key={key}>
            <button type="button" className="module-toggle" aria-expanded={open} data-active={containsRoute} title={name}
              onClick={() => {
                if (collapsed && !close) setCollapsed(false);
                setGroupPreferences(current => ({ ...current, [key]: !open }));
              }}><Icon size={19} aria-hidden="true" /><span>{name}</span><ChevronDown className="module-chevron" size={15} aria-hidden="true" /></button>
            {open && <div className="inventory-navigation">
              {entries.map(({ name, path }) => <NavLink key={path} to={path} end={path !== activePage?.path} onClick={close} title={name}><span>{name}</span></NavLink>)}
            </div>}
          </div>;
        })}
      </>}
      </>}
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
        <div className="brand">
          {!collapsed && <>
            <span className="brand-mark">{selectedBrand ? <img src={selectedBrand} alt="" width="40" height="40" /> : <LayoutDashboard size={19} />}</span>
            <strong><small>Administração</small>{selected?.company.name ?? "Painel"}</strong>
          </>}
          <Button className="icon-button desktop-trigger" aria-label={collapsedTitle} aria-pressed={collapsed}
            onClick={() => setCollapsed(!collapsed)}><PanelLeft size={19} /></Button>
        </div>
        {navigation()}
      </aside>
      <dialog ref={drawer} className="drawer" onClose={() => setQuery("")} aria-labelledby="drawer-title" onClick={(event) => {
        if (event.target === event.currentTarget) drawer.current?.close();
      }}>
        <div className="drawer-content">
          <div className="drawer-heading"><strong id="drawer-title">Navegação</strong>
            <Button className="icon-button" aria-label="Fechar navegação" onClick={() => drawer.current?.close()}><X size={20} /></Button>
          </div>
          {navigation(closeDrawer)}
        </div>
      </dialog>
      <nav className="admin-dock" aria-label="Atalhos">
        <NavLink end to={selected?.module.path ?? "/"}><LayoutDashboard size={20}/>Início</NavLink>
        {shortcuts.map(({ path, label, Icon }) =>
          <NavLink key={path} to={path}><Icon size={20}/>{label}</NavLink>)}
        <button type="button" aria-label="Abrir navegação" aria-haspopup="dialog" onClick={() => drawer.current?.showModal()}>
          <Menu size={21}/>Mais
        </button>
      </nav>
      <div className="shell-main">
        <header className="toolbar">
          <div className="toolbar-context">
            {selectedBrand && <img className="toolbar-brand" src={selectedBrand} alt="" width="36" height="36"/>}
            <Dropdown.Root>
              <Dropdown.Trigger asChild>
                <Button className="organization-trigger" aria-label="Trocar organização" title="Selecionar módulo" disabled={busy || !choices.length}>
                  {selected && <selected.module.icon size={18} aria-hidden="true"/>}
                  <span>{selected ? moduleLabel(selected.module) : "Escolher módulo"}</span><ChevronDown size={14} aria-hidden="true" />
                </Button>
              </Dropdown.Trigger>
              <Dropdown.Portal><Dropdown.Content className="account-menu" align="start" sideOffset={8}>
                {choices.map(({ company, module }) => {
                  const logo = organizationBrand(company.name, dark ? "dark" : "light");
                  return <Dropdown.Item key={company.id} className="menu-item organization-option"
                    disabled={company.id === selected?.company.id} onSelect={() => onSelect(company.id)}>
                    {logo && <img src={logo} alt="" width="24" height="24" />}<span>{company.name}<small aria-hidden="true">{moduleLabel(module)}</small></span>
                  </Dropdown.Item>;
                })}
              </Dropdown.Content></Dropdown.Portal>
            </Dropdown.Root>
          </div>
          <div className="toolbar-actions">
            {selected&&business==="martial_arts"&&<SchoolSearch key={user.id+selected.company.id} pages={school} scope={user.id+"."+selected.company.id} org={selected.company.id}/>}
            {selected && <Notifications key={user.id + selected.company.id} org={selected.company} userId={user.id} />}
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
                  {business==="martial_arts"&&user.platformAdmin&&<Dropdown.Item asChild><Link to="/usuarios" className="menu-item"><Users size={16}/>Usuários e acessos</Link></Dropdown.Item>}
                  <Dropdown.Item className="menu-item" disabled={busy} onSelect={onLogout}><LogOut size={16} /> Sair</Dropdown.Item>
                </Dropdown.Content>
              </Dropdown.Portal>
            </Dropdown.Root>
          </div>
        </header>
        <main ref={main} id="conteudo" tabIndex={-1} className="content">
          {!busy && activeModule && (activePage || inventoryLeaf) &&
            <nav className="breadcrumb" aria-label="Localização"><NavLink to={activeModule.path}>Início</NavLink>
              {activePage && <><span aria-hidden="true">/</span>{inventoryLeaf && activePage.name !== inventoryLeaf
                ? <NavLink to={activePage.path}>{activePage.name}</NavLink> : <span aria-current="page">{activePage.name}</span>}</>}
              {inventoryLeaf && activePage?.name !== inventoryLeaf && <><span aria-hidden="true">/</span><span aria-current="page">{inventoryLeaf}</span></>}
            </nav>}
          {!busy&&activeModule?.path==="/martial-arts"&&business==="martial_arts"&&<SchoolTabs pages={school}/>}
          {children}
        </main>
      </div>
    </div>
  );
}
