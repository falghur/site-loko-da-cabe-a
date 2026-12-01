import type {Organization} from '../../lib/auth-api';
const items=[['Configurações','settings','settings.read'],['Portal do aluno','portal-access','portal.manage'],['Galeria','gallery','content.read'],['Vídeos','videos','content.read'],['Divulgação automotiva','cross-promotion','settings.read'],['Modalidades','disciplines','disciplines.read'],['Professores','instructors','instructors.read'],['Alunos','students','students.read'],['Turmas','classes','classes.read'],['Matrículas','enrollments','enrollments.read'],['Presenças','attendance','attendance.read'],['Graduações','graduation','graduation.read'],['Exames','exams','exams.read'],['Aulas experimentais','inquiries','inquiries.read'],['Planos','plans','plans.read'],['Financeiro','finance','charges.read'],['Relatórios','reports','reports.read']] as const;
export function schoolLinks(org:Organization|null){if(org?.kind!=='martial_arts')return [];const links:{name:string;path:string}[]=items.filter(([, ,permission])=>org.permissions.includes('martial_arts.'+permission)).map(([name,path])=>({name,path:'/martial-arts/'+path}));if(!org.permissions.includes('martial_arts.attendance.read')&&org.permissions.includes('martial_arts.attendance.assigned.read'))links.push({name:'Presenças',path:'/martial-arts/attendance'});if(storeLinks(org).length)links.push({name:'Loja',path:'/martial-arts/store'});return links;}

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
