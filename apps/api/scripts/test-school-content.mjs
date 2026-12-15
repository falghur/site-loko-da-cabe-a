import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { DatabaseService } from '../src/core/database/database.service.ts';
import { SchoolContent } from '../src/modules/martial-arts/content/service.ts';

if (process.env.NODE_ENV !== 'test' || process.env.PLATFORM_DB_CLUSTER !== 'test') throw new Error('Somente bancos _test isolados.');
const db = new DatabaseService();
const service = new SchoolContent(db);
const org=randomUUID(), other=randomUUID(), actor=randomUUID();
const settings={revision:0,name:'Escola de teste',introduction:'',history:'',philosophy:'',valuesText:'',homepageText:'',telephone:null,whatsapp:null,email:null,address:null,socialUrl:null,businessHours:'',timezone:'America/Sao_Paulo',experimentalEnabled:false,homepageHeroMediaId:null,aboutSchoolMediaId:null,trialClassMediaId:null,published:true};
const discipline={revision:0,slug:'disciplina-teste',name:'Disciplina de teste',summary:'',description:'',history:'',benefits:'',audience:'',displayOrder:0,active:true,published:true};
try {
 await service.saveSettings(org,actor,settings);
 assert.equal((await service.settings(org)).name,settings.name);
 const customMessage = "Olá, tenho interesse em uma aula experimental.";
 await service.saveSettings(org,actor,{...settings,revision:1,whatsappMessage:customMessage});
 assert.equal((await service.settings(org)).whatsappMessage,customMessage);
 await service.saveSettings(org,actor,{...settings,revision:2});
 assert.equal((await service.settings(org)).whatsappMessage,customMessage);
 await service.saveSettings(org,actor,{...settings,revision:3,whatsappMessage:null});
 assert.equal((await service.settings(org)).whatsappMessage,null);
 assert.equal(await service.settings(other),null);
 await assert.rejects(()=>service.saveSettings(org,actor,settings),/alterados/);
 const created=await service.createDiscipline(org,actor,discipline);
 assert.equal((await service.disciplines(org,true)).length,1);
 assert.equal((await service.disciplines(other,true)).length,0);
 await service.updateDiscipline(org,String(created.id),actor,{...discipline,revision:1,published:false});
 assert.equal((await service.disciplines(org,true)).length,0);
 await assert.rejects(()=>service.updateDiscipline(org,String(created.id),actor,{...discipline,revision:1}),/alterada/);
 const instructor={revision:0,teachingTitle:'Instrutor',ranks:{[created.id]:'Graduação de teste'},name:'Professor de teste',biography:'',qualifications:'',graduation:'',phone:'+5511999990000',email:'private@example.test',platformUserId:null,active:true,published:true,disciplineIds:[String(created.id)]};
 const saved=await service.saveInstructor(org,null,actor,instructor);
 assert.equal((await service.instructors(org,false))[0].phone,instructor.phone);
 const publicRow=(await service.instructors(org,true))[0];
 assert.equal(publicRow.teachingTitle,instructor.teachingTitle);
 assert.deepEqual(publicRow.ranks,{}); // unpublished discipline
 await service.updateDiscipline(org,String(created.id),actor,{...discipline,revision:2});
 assert.deepEqual((await service.instructors(org,true))[0].ranks,instructor.ranks);
 assert.equal(publicRow.phone,undefined); assert.equal(publicRow.email,undefined);
 await assert.rejects(()=>service.saveInstructor(other,null,actor,instructor),/modalidades/);
 await service.saveInstructor(org,String(saved.id),actor,{...instructor,revision:1,published:false});
 assert.equal((await service.instructors(org,true)).length,0);
 console.log('Conteúdo: revisões, publicação, isolamento e dados privados verificados no PostgreSQL de teste.');
} finally { await db.onApplicationShutdown(); }
