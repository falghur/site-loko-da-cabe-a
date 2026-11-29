import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { DatabaseService } from '../src/core/database/database.service.ts';
import { SchoolContent } from '../src/modules/martial-arts/content/service.ts';
import { Classes } from '../src/modules/martial-arts/classes/service.ts';
import { classInput } from '../src/modules/martial-arts/classes/contracts.ts';
if(process.env.NODE_ENV!=='test'||process.env.PLATFORM_DB_CLUSTER!=='test')throw Error('Somente bancos _test.');
const db=new DatabaseService(),content=new SchoolContent(db),classes=new Classes(db),org=randomUUID(),other=randomUUID(),actor=randomUUID();
try {
 const d=await content.createDiscipline(org,actor,{revision:0,slug:'teste',name:'Teste',summary:'',description:'',history:'',benefits:'',audience:'',displayOrder:0,active:true,published:true});
 const i=await content.saveInstructor(org,null,actor,{revision:0,name:'Professor de teste',biography:'',qualifications:'',graduation:'',phone:null,email:null,platformUserId:null,active:true,published:true,disciplineIds:[String(d.id)]});
 const input={revision:0,disciplineId:String(d.id),name:'Turma de teste',minAge:null,maxAge:null,experienceLevel:null,capacity:20,location:'Sala de teste',active:true,publicSchedule:true,instructorIds:[i.id],sessions:[{weekday:1,startsAt:'10:00',endsAt:'11:00'}]};
 assert.equal(classInput.safeParse({...input,sessions:[{weekday:1,startsAt:'11:00',endsAt:'10:00'}]}).success,false);
 const first=await classes.save(org,null,actor,input); assert.equal(first.conflicts.length,0);
 const second=await classes.save(org,null,actor,{...input,name:'Segunda turma'});assert.equal(second.conflicts.length,1);
 const detail=await classes.detail(org,first.id);
 assert.equal(detail.sessions.length,1);
 assert.equal(detail.discipline,'Teste');
 assert.equal(detail.instructors[0].name,'Professor de teste');
 assert.equal(detail.availablePlaces,20);
 await assert.rejects(()=>classes.detail(other,first.id),/não encontrada/);
 await assert.rejects(()=>classes.save(other,null,actor,input),/Modalidade/);
 await classes.save(org,first.id,actor,{...input,revision:1,active:false});
 await assert.rejects(()=>classes.save(org,first.id,actor,{...input,revision:1}),/alterada/);
 console.log('Turmas: horários, conflitos, revisão e isolamento verificados em PostgreSQL de teste.');
}finally{await db.onApplicationShutdown()}
