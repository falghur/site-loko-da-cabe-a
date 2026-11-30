import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';import {DatabaseService} from '../src/core/database/database.service.ts';import {SchoolContent} from '../src/modules/martial-arts/content/service.ts';import {Students} from '../src/modules/martial-arts/students/service.ts';import {Enrollments} from '../src/modules/martial-arts/enrollments/service.ts';import {Progression} from '../src/modules/martial-arts/progression/service.ts';
if(process.env.NODE_ENV!=='test'||process.env.PLATFORM_DB_CLUSTER!=='test')throw Error('Somente bancos _test.');const db=new DatabaseService(),content=new SchoolContent(db),students=new Students(db),enrollments=new Enrollments(db),p=new Progression(db),org=randomUUID(),other=randomUUID(),actor=randomUUID();
try{const d=await content.createDiscipline(org,actor,{revision:0,slug:'teste',name:'Teste',summary:'',description:'',history:'',benefits:'',audience:'',displayOrder:0,active:true,published:false});const s=await students.save(org,null,actor,{revision:0,fullName:'Aluno teste',preferredName:null,dateOfBirth:'2000-01-01',phone:null,email:null,enrollmentDate:null,emergencyContact:null,observations:null,status:'active'});await enrollments.save(org,null,actor,{revision:0,studentId:s.id,disciplineId:String(d.id),startDate:'2026-01-01',endDate:null,status:'active',observations:null,classIds:[]});const initialRoster=await p.roster(org,{page:1,search:'Aluno',graduation:'missing'});
assert.equal(initialRoster.total,1);
assert.equal(initialRoster.missing,1);
assert.equal(initialRoster.items[0].levelName,null);
assert.equal((await p.roster(other,{page:1,search:''})).total,0);
const base={revision:0,disciplineId:String(d.id),name:'Nível inicial',displayOrder:0,color:null,minimumMonths:null,minimumAttendance:null,criteria:null,active:true};const l=await p.saveLevel(org,null,actor,base),l2=await p.saveLevel(org,null,actor,{...base,name:'Segundo nível',displayOrder:1}),l3=await p.saveLevel(org,null,actor,{...base,name:'Terceiro nível',displayOrder:2});const promotion={revision:0,studentId:s.id,disciplineId:String(d.id),newLevelId:l.id,promotionDate:'2026-01-01',instructorId:null,examResult:null,notes:null,eventType:'initial'};await p.promote(org,actor,promotion);await assert.rejects(()=>p.promote(org,actor,promotion),/alterada/);await p.promote(org,actor,{...promotion,revision:1,newLevelId:l2.id,eventType:'promotion'});assert.equal((await p.history(org,s.id,String(d.id))).events.length,2);assert.equal((await p.history(other,s.id,String(d.id))).events.length,0);const e=await p.saveExam(org,null,actor,{revision:0,disciplineId:String(d.id),date:'2026-12-01',location:null,notes:null});await p.participant(org,e.id,actor,{revision:0,studentId:s.id,result:'pending',observations:null});await assert.rejects(()=>p.promote(org,actor,{...promotion,revision:2,newLevelId:l3.id,eventType:'promotion',examId:e.id}),/aprovado/);await p.participant(org,e.id,actor,{revision:1,studentId:s.id,result:'approved',observations:null});await assert.rejects(()=>p.participant(org,e.id,actor,{revision:1,studentId:s.id,result:'approved',observations:null}),/alterada/);const batchInput={items:[{studentId:s.id,revision:2,newLevelId:l3.id}]};
await assert.rejects(()=>p.promoteExamBatch(other,e.id,actor,batchInput),/não encontrado/);
assert.equal((await p.promoteExamBatch(org,e.id,actor,batchInput)).results[0].success,true);
const repeated=await p.promoteExamBatch(org,e.id,actor,{items:[{...batchInput.items[0],revision:3}]});
assert.equal(repeated.results[0].success,false);
assert.match(repeated.results[0].message,/já registrada/);
const result=await p.history(org,s.id,String(d.id));assert.equal(result.events.length,3);assert.equal(result.events[0].examId,e.id);const roster=await p.roster(org,{page:1,search:'',discipline:d.id,level:l3.id,graduation:'registered'});
assert.equal(roster.registered,1);
assert.equal(roster.items[0].levelName,'Terceiro nível');
assert.equal(roster.items[0].lastPromotion,'2026-12-01');
assert.equal((await p.roster(org,{page:1,search:'',className:'Turma inexistente'})).items.length,0);
const alternate = await content.createDiscipline(org,actor,{revision:0,slug:'outra',name:'Outra modalidade',summary:'',
  description:'',history:'',benefits:'',audience:'',displayOrder:1,active:true,published:false});
await enrollments.save(org,null,actor,{revision:0,studentId:s.id,disciplineId:alternate.id,startDate:'2026-01-01',
  endDate:null,status:'active',observations:null,classIds:[]});
const alternateLevel=await p.saveLevel(org,null,actor,{...base,disciplineId:alternate.id,name:'Nível de outra modalidade'});
await p.promote(org,actor,{...promotion,disciplineId:alternate.id,newLevelId:alternateLevel.id,notes:'Graduação anterior à matrícula'});
await p.promote(org,actor,{...promotion,revision:3,newLevelId:l2.id,eventType:'correction',notes:'Correção sintética'});
assert.equal((await p.history(org,s.id,d.id)).events[0].eventType,'correction');
assert.equal((await p.history(org,s.id,alternate.id)).current.levelId,alternateLevel.id);
assert.equal((await p.history(org,s.id,d.id)).current.levelId,l2.id);
console.log('Graduação e exames: histórico, revisão, aprovação e vínculo da promoção com exame verificados em PostgreSQL de teste.');}finally{await db.onApplicationShutdown()}
