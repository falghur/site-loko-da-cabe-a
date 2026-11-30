import assert from 'node:assert/strict';
import { randomUUID, randomBytes } from 'node:crypto';
import sharp from 'sharp';
import { sql } from '@platform/database';
import { DatabaseService } from '../src/core/database/database.service.ts';
import { ImageProcessing } from '../src/core/media/image-processing.ts';
import { Vehicles } from '../src/modules/automotive/inventory/vehicles.ts';
import { UpcomingArrivalMedia } from '../src/modules/automotive/commercial/arrival-media.ts';
import { AutomotiveExpansion } from '../src/modules/automotive/commercial/expansion.ts';
import { AutomotiveContacts } from '../src/modules/automotive/contacts/service.ts';
import { publicLeadInput, leadListQuery } from '../src/modules/automotive/contacts/contracts.ts';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

if (process.env.NODE_ENV !== 'test' || process.env.PLATFORM_DB_CLUSTER !== 'test') throw Error('Somente bancos _test.');
const storageRoot = await mkdtemp(join(tmpdir(), 'arrival-fixture-'));
process.env.MEDIA_STORAGE_ROOT = storageRoot;
process.env.AUTH_SECRET = randomBytes(32).toString('base64url');
const db = new DatabaseService(), org = randomUUID(), other = randomUUID(), actor = randomUUID();
const images = new ImageProcessing(), media = new UpcomingArrivalMedia(db, images);
const vehicles = new Vehicles(db, null), contacts = new AutomotiveContacts(db);
const service = new AutomotiveExpansion(db, vehicles, null, media);
try {
  await mkdir(join(storageRoot, 'automotive-arrival-photos'));
  await media.onModuleInit();
  const arrival = await service.saveArrival(org, actor, { title: 'Chegada fixture', published: true });
  assert.equal((await service.arrivals(org, true)).length, 1);
  assert.equal((await service.arrivals(other, true)).length, 0);
  const png = await sharp({ create: { width: 64, height: 48, channels: 3, background: '#245078' } }).png().toBuffer();
  const photoResult = await media.upload(org, arrival.id, actor, 'Foto autorizada de fixture', png, true);
  assert.equal(photoResult.length, 1);
  assert.equal((await media.list(other, arrival.id, true)).length, 0);
  const interest = publicLeadInput.parse({ organizationId: org, submissionKey: randomUUID(), vehicleSlug: null,
    upcomingArrivalId: arrival.id, name: 'Lead fixture', phone: '(42) 99999-9999', email: null,
    message: 'Interesse de teste', privacyAccepted: true });
  await contacts.submit(interest);
  const leadQuery = leadListQuery.parse({ page: 1, pageSize: 20, upcomingArrivalId: arrival.id });
  assert.equal((await contacts.list(org, leadQuery)).items.length, 1);
  assert.equal((await contacts.list(other, leadListQuery.parse({ page: 1, pageSize: 20, upcomingArrivalId: arrival.id }))).items.length, 0);
  const converted = await Promise.all([service.convertArrival(org, arrival.id, actor), service.convertArrival(org, arrival.id, actor)]);
  assert.equal(converted[0].id, converted[1].id);
  assert.equal(converted[0].publication, 'draft');
  const preserved = (await service.arrivals(org, true))[0];
  assert.equal(preserved.convertedVehicleId, converted[0].id);
  const persistedLead = (await contacts.list(org, leadQuery)).items[0];
  assert.equal(persistedLead.vehicleId, converted[0].id);
  assert.equal(persistedLead.upcomingArrivalId, arrival.id);
  const photoLinks = await db.connections.automotive.db.execute(sql`SELECT count(*)::int AS count FROM platform.vehicle_photographs
    WHERE organization_id=${org} AND vehicle_id=${converted[0].id}`);
  assert.equal(photoLinks.rows[0].count, 1);
  const variants = await db.connections.automotive.db.execute(sql`SELECT count(*)::int AS count FROM platform.vehicle_photo_variants
    WHERE organization_id=${org} AND vehicle_id=${converted[0].id}`);
  assert.equal(variants.rows[0].count, 3);
  await assert.rejects(() => media.upload(org, arrival.id, actor, 'Foto tardia', png, true));
  await assert.rejects(() => service.convertArrival(other, arrival.id, actor));
  console.log('Chegada: teaser, foto, lead, conversão concorrente, rascunho, mídia reaproveitada, vínculos preservados e isolamento verificados em _test.');
} finally { await db.onApplicationShutdown(); await rm(storageRoot, { recursive: true, force: true }); }
