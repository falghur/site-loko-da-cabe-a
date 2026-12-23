import type {Organization} from '../../lib/auth-api';
const items=[['Eventos','events','events.read'],['Certificados','certificates','certificates.read'],['Conquistas verificadas','achievements','graduation.manage'],['Avaliações e evolução','academic-assessments','graduation.manage'],['Configurações','settings','settings.read'],['Portal do aluno','portal-access','portal.manage'],['Avisos do portal','announcements','portal.manage'],['Currículos','curricula','content.manage'],['Conteúdos de treinamento','training-library','content.manage'],['Rotinas de treino','training-routines','content.manage'],['Galeria','gallery','content.read'],['Vídeos','videos','content.read'],['Divulgação automotiva','cross-promotion','settings.read'],['Modalidades','disciplines','disciplines.read'],['Professores','instructors','instructors.read'],['Alunos','students','students.read'],['Turmas','classes','classes.read'],['Matrículas','enrollments','enrollments.read'],['Presenças','attendance','attendance.read'],['Graduações','graduation','graduation.read'],['Exames','exams','exams.read'],['Aulas experimentais','inquiries','inquiries.read'],['Planos','plans','plans.read'],['Financeiro','finance','charges.read'],['Relatórios','reports','reports.read']] as const;
export function schoolLinks(org: Organization | null) {
  if (org?.kind !== "martial_arts") return [];
  const has = (permission: string) => org.permissions.includes("martial_arts." + permission);
  const links: { name: string; path: string }[] = items.filter(([, path, permission]) => {
    if (path === "curricula" || path === "training-library" || path === "training-routines") return has("content.manage") || has("training.assigned.manage");
    if (path === "students") return has("students.read") && has("guardians.read");
    if (path === "attendance") return has("attendance.read") || has("attendance.assigned.read");
    if (path === "videos") return has("content.read") || has("content.manage");
    if (path === "cross-promotion") return has("settings.read") || has("settings.manage");
    return has(permission);
  }).map(([name, path]) => ({ name, path: "/martial-arts/" + path }));
  if (has("students.read")) links.push({ name: "Cadastros de alunos", path: "/martial-arts/students/registrations" });
  if (has("students.manage") && has("students.read")) links.push({ name: "Importar alunos", path: "/martial-arts/students/import" });
  if (storeLinks(org).length) links.push(...storeLinks(org));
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
