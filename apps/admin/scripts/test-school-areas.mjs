import assert from 'node:assert/strict';
import test from 'node:test';
import {schoolAreas,schoolArea,schoolLinks} from '../src/modules/martial-arts/navigation.ts';
const school=permissions=>({kind:'martial_arts',permissions});
test('twelve primary pages including home, every visible link belongs to one area',()=>{
 const pages=schoolLinks(school({includes:()=>true}));
 const areas=schoolAreas(pages);
 assert.equal(areas.length+1,12);
 assert.deepEqual(areas.flatMap(a=>a.entries.map(e=>e.path)).sort(),pages.map(p=>p.path).sort());
 assert(!pages.some(p=>p.path.includes('cross-promotion')));
 assert.equal(areas.find(a=>a.name==='Loja').path,'/martial-arts/store/products');
 for(const [leaf,name] of [['students/import','Alunos'],['inquiries/id','Alunos'],['classes/id','Turmas'],['store/sales/new','Loja'],['exams','Eventos'],['plans','Financeiro']])
   assert.equal(schoolArea(pages,'/martial-arts/'+leaf)?.name,name);
});
test('a limited profile lands on an authorized page and never inherits Automotive access',()=>{
 assert.deepEqual(schoolAreas(schoolLinks(school(['martial_arts.inquiries.read','martial_arts.attendance.assigned.read','martial_arts.store.orders.read']))).map(a=>a.path),
 ['/martial-arts/inquiries','/martial-arts/attendance','/martial-arts/store/orders']);
 assert.deepEqual(schoolLinks({kind:'automotive',permissions:['martial_arts.classes.read']}),[]);
});

test('the Automotive sections keep the original links and mobile destinations',async()=>{
 const {navigationGroups,mobileShortcuts}=await import('../src/app/navigation-groups.ts');
 const pages=['vehicles','catalog','leads','visits','radar','arrivals','videos','testimonials','cross-promotion','settings']
   .map(name=>({name,path:'/automotive/'+name}));
 const groups=navigationGroups('/automotive',pages);
 assert.deepEqual(groups.map(g=>g.name),['Estoque','Comercial','Próximas chegadas','Mídia','Site institucional','Configurações']);
 assert.deepEqual(groups.flatMap(g=>g.entries),pages);
 assert.deepEqual(mobileShortcuts(pages).map(p=>p.path),['/automotive/vehicles','/automotive/leads','/automotive/visits']);
});
