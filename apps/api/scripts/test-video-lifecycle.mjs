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
const db=new Client({host:'postgres-test',database:'automotive_test',user:'platform_automotive_migrator_test',password:process.env.PLATFORM_AUTOMOTIVE_MIGRATOR_PASSWORD});
await db.connect(); assert.equal((await db.query("SELECT current_setting('platform.cluster_kind') AS kind")).rows[0].kind,'test');
const database=new DatabaseService(), service=new VideoLibrary(database,new ImageProcessing());
const org=randomUUID(),actor=randomUUID(),meta={title:'SYNTHETIC GOAL16B',description:null,transcript:null};
await mkdir(join(root,'automotive-videos')); await mkdir(join(root,'martial-arts-videos'));
const upload=(id,revision)=>service.upload('automotive',org,actor,Readable.from([Buffer.from('synthetic source')]),meta,true,id,revision);
const row=async id=>(await db.query('SELECT * FROM platform.video_media WHERE organization_id=$1 AND id=$2',[org,id])).rows[0];
const lease=async id=>{const token=randomUUID();await db.query("UPDATE platform.video_processing_jobs SET state='running',claim_token=$3 WHERE organization_id=$1 AND media_id=$2",[org,id,token]);await db.query("UPDATE platform.video_media SET state='processing' WHERE organization_id=$1 AND id=$2",[org,id]);return {organizationId:org,mediaId:id,claimToken:token,attempts:1};};
const output=()=>({videoKey:randomUUID().replaceAll('-','')+'-optimized.mp4',posterKey:null,duration:1,width:16,height:16,outputBytes:1});
try {
 const first=await upload(); const old=await lease(first.id);
 const replaced=await upload(first.id,first.revision);
 await assert.rejects(()=>service.completeJob('automotive',old,output()));
 assert.equal((await row(first.id)).state,'queued');
 const failed=await lease(first.id);await service.failJob('automotive',failed,'synthetic failure',true);
 const retry=await service.retry('automotive',org,first.id,actor,replaced.revision);
 assert.equal(retry.state,'queued');
 const active=await lease(first.id);
 await Promise.all([service.remove('automotive',org,first.id,actor,retry.revision),service.failJob('automotive',active,'late failure',true)]);
 await assert.rejects(()=>service.completeJob('automotive',active,output()));
 await service.remove('automotive',org,first.id,actor,1);
 assert.equal((await row(first.id)).state,'removed');
 assert.equal((await db.query('SELECT claim_token FROM platform.video_processing_jobs WHERE organization_id=$1 AND media_id=$2',[org,first.id])).rows[0].claim_token,null);
 assert.deepEqual(await readdir(join(root,'automotive-videos')),[]);
 const ready=await upload();const readyJob=await lease(ready.id);const data=output();
 await service.stores.automotive.write(data.videoKey,Buffer.from('processed fixture'));
 await service.completeJob('automotive',readyJob,data);
 const shared=await upload();
 await db.query('UPDATE platform.video_media SET poster_key=$3 WHERE organization_id=$1 AND id=$2',[org,shared.id,data.videoKey]);
 await service.remove('automotive',org,ready.id,actor,ready.revision);
 assert.equal(await service.stores.automotive.exists(data.videoKey),true);
 const originalDelete=service.stores.automotive.delete.bind(service.stores.automotive);
 service.stores.automotive.delete=async()=>{throw Error('synthetic cleanup failure');};
 await service.remove('automotive',org,shared.id,actor,shared.revision);
 assert.equal(await service.stores.automotive.exists(data.videoKey),true);
 service.stores.automotive.delete=originalDelete;
 await service.cleanupRemovedFiles('automotive');
 assert.deepEqual(await readdir(join(root,'automotive-videos')),[]);
 for(let attempt=0;attempt<12;attempt++) {
  const video=await upload();const job=await lease(video.id);const result=output();
  await service.stores.automotive.write(result.videoKey,Buffer.from('concurrent output'));
  const outcomes=await Promise.allSettled([
   service.completeJob('automotive',job,result),
   service.remove('automotive',org,video.id,actor,video.revision)
  ]);
  assert.equal(outcomes[1].status,'fulfilled');
  assert.equal((await row(video.id)).state,'removed');
  await assert.rejects(()=>service.completeJob('automotive',job,result));
  // processJob removes its own unpublished output when stale completion fails.
  await service.deleteUnreferencedFile('automotive',result.videoKey).catch(e=>{if(e.code!=='ENOENT')throw e;});
 }
 assert.deepEqual(await readdir(join(root,'automotive-videos')),[]);
 console.log('PASS 12 concurrent completion/removal races: tombstones stable, stale leases rejected, no output files remain');
 console.log('PASS replacement, stale lease rejection, failed processing retry, concurrent removal/failure, repeated removal, processed removal, shared reference preservation, cleanup failure/retry');
} finally {
 await db.query('DELETE FROM platform.video_events WHERE organization_id=$1',[org]);
 await db.query('DELETE FROM platform.video_processing_jobs WHERE organization_id=$1',[org]);
 await db.query('DELETE FROM platform.video_media WHERE organization_id=$1',[org]);
 assert.equal((await db.query('SELECT count(*)::int AS n FROM platform.video_media WHERE organization_id=$1',[org])).rows[0].n,0);
 await database.onApplicationShutdown();await db.end();await rm(root,{recursive:true});console.log('Synthetic records and isolated files cleaned');
}
