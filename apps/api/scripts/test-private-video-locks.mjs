import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { mkdir, mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
if(process.env.NODE_ENV!=='test'||process.env.PLATFORM_DB_CLUSTER!=='test') throw Error('Isolated test cluster required');
const root=await mkdtemp(join(tmpdir(),'video-lifecycle-')); process.env.MEDIA_STORAGE_ROOT=root;
const { DatabaseService }=await import('../src/core/database/database.service.ts');
const { ImageProcessing }=await import('../src/core/media/image-processing.ts');
const { VideoLibrary }=await import('../src/core/video/video.service.ts');
const { Client }=createRequire('/workspace/packages/database/package.json')('pg');
const db=new Client({host:'postgres-test',database:'martial_arts_test',user:'platform_martial_arts_migrator_test',password:process.env.PLATFORM_MARTIAL_ARTS_MIGRATOR_PASSWORD});
await db.connect(); assert.equal((await db.query("SELECT current_setting('platform.cluster_kind') AS kind")).rows[0].kind,'test');
const database=new DatabaseService(), service=new VideoLibrary(database,new ImageProcessing());
const org=randomUUID(),actor=randomUUID(),meta={title:'SYNTHETIC GOAL16B',description:null,transcript:null};
await mkdir(join(root,'automotive-videos')); await mkdir(join(root,'martial-arts-videos'));
const upload=(id,revision)=>service.upload('martial-arts',org,actor,Readable.from([Buffer.from('synthetic source')]),meta,true,id,revision,'training_library');
const row=async id=>(await db.query('SELECT * FROM platform.video_media WHERE organization_id=$1 AND id=$2',[org,id])).rows[0];
const lease=async id=>{const token=randomUUID();await db.query("UPDATE platform.video_processing_jobs SET state='running',claim_token=$3 WHERE organization_id=$1 AND media_id=$2",[org,id,token]);await db.query("UPDATE platform.video_media SET state='processing' WHERE organization_id=$1 AND id=$2",[org,id]);return {organizationId:org,mediaId:id,claimToken:token,attempts:1};};
const output=()=>({videoKey:randomUUID().replaceAll('-','')+'-optimized.mp4',posterKey:null,duration:1,width:16,height:16,outputBytes:1});
try {
 const first=await upload();const active=await lease(first.id);
 await service.failJob('martial-arts',active,'Synthetic failure',true);
 const retried=await service.retryTrainingVideo('martial-arts',org,first.id,actor,first.revision);
 assert.equal(retried.state,'queued');
 const stale=await lease(first.id);
 await Promise.all([
  service.removeTrainingVideo('martial-arts',org,first.id,actor,retried.revision),
  service.failJob('martial-arts',stale,'Late synthetic failure',true)
 ]);
 assert.equal((await row(first.id)).state,'removed');
 await assert.rejects(()=>service.completeJob('martial-arts',stale,output()));
 console.log('PASS private-video retry and removal versus stale failure/completion with original source; processed removal remains separately blocked by existing constraint');
} finally {
 await db.query('DELETE FROM platform.video_events WHERE organization_id=$1',[org]);
 await db.query('DELETE FROM platform.video_processing_jobs WHERE organization_id=$1',[org]);
 await db.query('DELETE FROM platform.video_media WHERE organization_id=$1',[org]);
 assert.equal((await db.query('SELECT count(*)::int AS n FROM platform.video_media WHERE organization_id=$1',[org])).rows[0].n,0);
 await database.onApplicationShutdown();await db.end();await rm(root,{recursive:true});console.log('Synthetic records and isolated files cleaned');
}
