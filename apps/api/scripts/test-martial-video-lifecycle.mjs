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
const org=randomUUID(),actor=randomUUID(),meta={title:'SYNTHETIC GOAL16C',description:null,transcript:null};
await mkdir(join(root,'automotive-videos')); await mkdir(join(root,'martial-arts-videos'));
const visibility=process.env.VIDEO_TEST_VISIBILITY==='training_library'?'training_library':'public';
const remove=(...args)=>visibility==='public'?service.remove('martial-arts',...args):service.removeTrainingVideo('martial-arts',...args);
const retryVideo=(...args)=>visibility==='public'?service.retry('martial-arts',...args):service.retryTrainingVideo('martial-arts',...args);
const upload=(id,revision)=>service.upload('martial-arts',org,actor,Readable.from([Buffer.from('synthetic source')]),meta,true,id,revision,visibility);
const row=async id=>(await db.query('SELECT * FROM platform.video_media WHERE organization_id=$1 AND id=$2',[org,id])).rows[0];
const lease=async id=>{const token=randomUUID();await db.query("UPDATE platform.video_processing_jobs SET state='running',claim_token=$3 WHERE organization_id=$1 AND media_id=$2",[org,id,token]);await db.query("UPDATE platform.video_media SET state='processing' WHERE organization_id=$1 AND id=$2",[org,id]);return {organizationId:org,mediaId:id,claimToken:token,attempts:1};};
const output=()=>({videoKey:randomUUID().replaceAll('-','')+'-optimized.mp4',posterKey:randomUUID().replaceAll('-','')+'-poster.webp',duration:1,width:16,height:16,outputBytes:1});
try {
 const first=await upload();
 await assert.rejects(()=>db.query("UPDATE platform.video_media SET source_key=NULL WHERE organization_id=$1 AND id=$2",[org,first.id]),e=>e.code==='23514');
 if(visibility==='training_library') {
  await assert.rejects(()=>service.get('martial-arts',org,first.id));
  assert.ok(!(await service.list('martial-arts',org)).some(v=>v.id===first.id));
 }
 const old=await lease(first.id);
 const replaced=await upload(first.id,first.revision);
 await assert.rejects(()=>service.completeJob('martial-arts',old,output()));
 assert.equal((await row(first.id)).state,'queued');
 const failed=await lease(first.id);await service.failJob('martial-arts',failed,'synthetic failure',true);
 const retry=await retryVideo(org,first.id,actor,replaced.revision);
 assert.equal(retry.state,'queued');
 const active=await lease(first.id);
 await Promise.all([remove(org,first.id,actor,retry.revision),service.failJob('martial-arts',active,'late failure',true)]);
 await assert.rejects(()=>service.completeJob('martial-arts',active,output()));
 await remove(org,first.id,actor,1);
 assert.equal((await row(first.id)).state,'removed');
 assert.equal((await db.query('SELECT claim_token FROM platform.video_processing_jobs WHERE organization_id=$1 AND media_id=$2',[org,first.id])).rows[0].claim_token,null);
 assert.deepEqual(await readdir(join(root,'martial-arts-videos')),[]);
 const ready=await upload();const readyJob=await lease(ready.id);const data=output();
 await service.stores['martial-arts'].write(data.videoKey,Buffer.from('processed fixture'));
 await service.stores['martial-arts'].write(data.posterKey,Buffer.from('synthetic poster')); 
 await service.completeJob('martial-arts',readyJob,data);
 const shared=await upload();
 await db.query('UPDATE platform.video_media SET poster_key=$3 WHERE organization_id=$1 AND id=$2',[org,shared.id,data.videoKey]);
 await remove(org,ready.id,actor,ready.revision);
 assert.equal(await service.stores['martial-arts'].exists(data.videoKey),true);
 const originalDelete=service.stores['martial-arts'].delete.bind(service.stores['martial-arts']);
 service.stores['martial-arts'].delete=async()=>{throw Error('synthetic cleanup failure');};
 await remove(org,shared.id,actor,shared.revision);
 assert.equal(await service.stores['martial-arts'].exists(data.videoKey),true);
 service.stores['martial-arts'].delete=originalDelete;
 await service.cleanupRemovedFiles('martial-arts');
 assert.deepEqual(await readdir(join(root,'martial-arts-videos')),[]);
 for(let attempt=0;attempt<12;attempt++) {
  const video=await upload();const job=await lease(video.id);const result=output();
  await service.stores['martial-arts'].write(result.videoKey,Buffer.from('concurrent output'));
  const outcomes=await Promise.allSettled([
   service.completeJob('martial-arts',job,result),
   remove(org,video.id,actor,video.revision)
  ]);
  assert.equal(outcomes[1].status,'fulfilled');
  assert.equal((await row(video.id)).state,'removed');
  await assert.rejects(()=>service.completeJob('martial-arts',job,result));
  // processJob removes its own unpublished output when stale completion fails.
  await service.deleteUnreferencedFile('martial-arts',result.videoKey).catch(e=>{if(e.code!=='ENOENT')throw e;});
 }
 assert.deepEqual(await readdir(join(root,'martial-arts-videos')),[]);
 console.log('PASS 12 concurrent completion/removal races: tombstones stable, stale leases rejected, no output files remain');
 console.log('Visibility:',visibility);
 console.log('PASS replacement, stale lease rejection, failed processing retry, concurrent removal/failure, repeated removal, processed removal, shared reference preservation, cleanup failure/retry');
} finally {
 await db.query('DELETE FROM platform.video_events WHERE organization_id=$1',[org]);
 await db.query('DELETE FROM platform.video_processing_jobs WHERE organization_id=$1',[org]);
 await db.query('DELETE FROM platform.video_media WHERE organization_id=$1',[org]);
 assert.equal((await db.query('SELECT count(*)::int AS n FROM platform.video_media WHERE organization_id=$1',[org])).rows[0].n,0);
 await database.onApplicationShutdown();await db.end();await rm(root,{recursive:true});console.log('Synthetic records and isolated files cleaned');
}
