import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { DatabaseService } from '../src/core/database/database.service.ts';
import { Students } from '../src/modules/martial-arts/students/service.ts';
if(process.env.NODE_ENV!=='test'||process.env.PLATFORM_DB_CLUSTER!=='test')throw Error('Somente bancos _test.');
const db=new DatabaseService(),service=new Students(db),org=randomUUID(),other=randomUUID(),actor=randomUUID();
const student={revision:0,fullName:'Aluno de teste',preferredName:null,dateOfBirth:'2010-01-01',phone:null,email:null,enrollmentDate:null,emergencyContact:null,observations:null,status:'active'};
const guardian={revision:0,name:'Responsável de teste',phone:'+5511999990000',email:null};
try {
 const a=await service.save(org,null,actor,student), b=await service.save(org,null,actor,{...student,fullName:'Segundo aluno'}),g=await service.saveGuardian(org,null,actor,guardian);
 assert.equal((await service.list(org,{page:1})).items.length,2);
 assert.equal((await service.list(other,{page:1})).items.length,0);
 await service.link(org,a.id,actor,{guardianId:g.id,relationship:'Responsável',authorizedContact:true});
 await service.link(org,b.id,actor,{guardianId:g.id,relationship:'Responsável',authorizedContact:true});
 assert.equal((await service.detail(org,a.id)).guardians.length,1);
 await assert.rejects(()=>service.link(other,a.id,actor,{guardianId:g.id,relationship:'Responsável',authorizedContact:true}));
 await assert.rejects(()=>service.save(org,a.id,actor,{...student,revision:1}),/alterado/);
 await service.save(org,a.id,actor,{...student,revision:2,status:'inactive'});
 assert.equal((await service.detail(org,a.id)).student.status,'inactive');
 console.log('Alunos e responsáveis: revisão, vínculos e isolamento verificados no PostgreSQL de teste.');
} finally {await db.onApplicationShutdown();}
