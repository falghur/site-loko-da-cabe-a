import type {Organization} from '../../lib/auth-api';
const items=[['Eventos','events','events.read'],['Recebimentos','certificates','certificates.read'],['Conquistas verificadas','achievements','graduation.manage'],['Avaliações e evolução','academic-assessments','graduation.manage'],['Geral','settings','settings.read'],['Portal do aluno','portal-access','portal.manage'],['Avisos do portal','announcements','portal.manage'],['Currículos','curricula','content.manage'],['Conteúdos','training-library','content.manage'],['Rotinas marciais','training-routines','content.manage'],['Galeria','gallery','content.read'],['Vídeos','videos','content.read'],['Modalidades','disciplines','disciplines.read'],['Equipe','instructors','instructors.read'],['Alunos','students','students.read'],['Turmas','classes','classes.read'],['Matrículas','enrollments','enrollments.read'],['Presenças','attendance','attendance.read'],['Graduações','graduation','graduation.read'],['Exames','exams','exams.read'],['Interessados','inquiries','inquiries.read'],['Planos','plans','plans.read'],['Mensalidades','finance','charges.read'],['Relatórios','reports','reports.read']] as const;
export function schoolLinks(org: Organization | null) {
  if (org?.kind !== "martial_arts") return [];
  const has = (permission: string) => org.permissions.includes("martial_arts." + permission);
  const links: { name: string; path: string }[] = items.filter(([, path, permission]) => {
    if (path === "curricula" || path === "training-library" || path === "training-routines") return has("content.manage") || has("training.assigned.manage");
    if (path === "students") return has("students.read") && has("guardians.read");
    if (path === "attendance") return has("attendance.read") || has("attendance.assigned.read");
    if (path === "videos") return has("content.read") || has("content.manage");
    return has(permission);
  }).map(([name, path]) => ({ name, path: "/martial-arts/" + path }));
  if (has("students.read")) links.push({ name: "Cadastros", path: "/martial-arts/students/registrations" });
  if (has("students.manage") && has("students.read")) links.push({ name: "Importar alunos", path: "/martial-arts/students/import" });
  if (storeLinks(org).length) links.push(...storeLinks(org), {name:"Resumo da loja",path:"/martial-arts/store/overview"});
  if (has("settings.manage") && has("settings.read")) links.push({name:"Conteúdo editorial",path:"/martial-arts/editorial"});
  if (has("settings.read") || has("disciplines.read") || has("instructors.read") || has("graduation.read"))
    links.push({name:"Configurações",path:"/martial-arts/configuration"});
  return links;
}


const storeItems = [
  ['Produtos', 'products', 'products.read'],
  ['Categorias', 'categories', 'products.read'],
  ['Estoque', 'inventory', 'inventory.read'],
  ['Vendas', 'sales', 'sales.read'],
  ['Pedidos', 'orders', 'orders.read'],
] as const;

export function storeLinks(org: Organization) {
  return storeItems.filter(([, path, permission]) => org.permissions.includes('martial_arts.store.' + permission) ||
      (path === 'products' && org.permissions.includes('martial_arts.store.products.manage')))
    .map(([name, path]) => ({ name, path: '/martial-arts/store/' + path }));
}

export type SchoolPage = {name:string;path:string};
const sections = [
  ["Gestão da escola","Alunos",["students","students/registrations","inquiries","students/import","achievements","academic-assessments"]],
  ["Gestão da escola","Turmas",["classes","enrollments"]],
  ["Gestão da escola","Presenças",["attendance"]],
  ["Gestão da escola","Treinamento",["curricula","training-library","training-routines"]],
  ["Gestão da escola","Eventos",["events","exams","certificates"]],
  ["Gestão comercial","Financeiro",["finance","plans","reports"]],
  ["Gestão comercial","Loja",["store/products","store/sales","store/orders","store/categories","store/inventory","store/overview"]],
  ["Comunicação e conteúdo","Comunicação",["announcements"]],
  ["Comunicação e conteúdo","Site institucional",["editorial","gallery","videos"]],
  ["Comunicação e conteúdo","Portal do aluno",["portal-access"]],
  ["Configurações","Configurações",["configuration","settings","disciplines","instructors","graduation"]],
] as const;

export function schoolAreas(pages: SchoolPage[]) {
  const index = new Map(pages.map(page => [page.path,page]));
  return sections.flatMap(([group,name,paths]) => {
    const entries = paths.flatMap(path => index.get('/martial-arts/'+path) ?? []);
    return entries.length ? [{group,name,entries,path:entries[0].path}] : [];
  });
}

export function schoolArea(pages: SchoolPage[], pathname:string) {
  const page=pages.filter(p=>pathname===p.path||pathname.startsWith(p.path+'/'))
    .sort((x,y)=>y.path.length-x.path.length)[0];
  return page && schoolAreas(pages).find(area=>area.entries.includes(page));
}
