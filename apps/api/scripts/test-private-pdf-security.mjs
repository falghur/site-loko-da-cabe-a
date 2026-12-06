import assert from 'node:assert/strict';
import { mkdir, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { randomUUID } from 'node:crypto';

const root = `/tmp/private-pdf-security-${process.pid}`;
process.env.MEDIA_STORAGE_ROOT = root;
await mkdir(root, { recursive: true, mode: 0o700 });

const [{ DatabaseService }, { TrainingLibrary }, { PrivatePdfScanQueue },
  { ClamAvPrivatePdfScanner, PdfScanFailure }, { PDFDocument, PDFName }, { sql }] = await Promise.all([
  import('../src/core/database/database.service.ts'),
  import('../src/modules/martial-arts/training-library/service.ts'),
  import('../src/modules/martial-arts/training-library/pdf-scan-queue.ts'),
  import('../src/modules/martial-arts/training-library/private-pdf-scanner.ts'),
  import('pdf-lib'), import('@platform/database'),
]);

assert.equal(process.env.NODE_ENV, 'test');
assert.equal(process.env.PLATFORM_DB_CLUSTER, 'test');
assert.match(process.env.PLATFORM_MARTIAL_ARTS_RUNTIME_PASSWORD ?? '', /^[A-Za-z0-9_-]{24,}$/);
const database = new DatabaseService();
const db = database.connections.martialArts.db;
const library = new TrainingLibrary(database, {}, {}, {});
await library.onModuleInit();
const orgA = randomUUID(), orgB = randomUUID(), actor = randomUUID();
const categoryA = randomUUID(), categoryB = randomUUID(), materialA = randomUUID(), materialB = randomUUID();
const orgIds = [orgA, orgB, '304156fb-817f-4336-a091-79c2e5f7f5cc', 'bbda0d9a-5f2a-4e06-921e-8d32ab887da6'];
const orgArray = sql`ARRAY[${sql.join(orgIds.map((id) => sql`${id}::uuid`), sql`, `)}]::uuid[]`;
const keyFor = (id) => `${id.replaceAll('-', '')}-training.pdf`;

async function makeMaterial(org, category, id, title) {
  await db.execute(sql`INSERT INTO platform.training_library_categories (organization_id,id,slug,name,created_by,updated_by)
    VALUES (${org},${category},${`test-${category.replaceAll('-', '')}`},${'Synthetic PDF test'},${actor},${actor})`);
  await db.execute(sql`INSERT INTO platform.training_materials
    (organization_id,id,category_id,title,created_by,updated_by) VALUES (${org},${id},${category},${title},${actor},${actor})`);
}
async function validPdf(title = 'Synthetic training handout') {
  const document = await PDFDocument.create();
  document.addPage([300, 200]).drawText(title, { x: 20, y: 100 });
  document.setTitle(title);
  return Buffer.from(await document.save());
}
async function upload(org, material, name, bytes) {
  return library.uploadPdf(org, actor, material, name, `${name}.pdf`, bytes);
}
async function state(org, material, id) {
  const { rows: [row] } = await db.execute(sql`SELECT pdf_scan_state AS state,pdf_scan_error_code AS error,
    removed_at AS removed,pdf_cleanup_pending AS "cleanupPending",pdf_cleanup_lease_until AS "cleanupLease",
    storage_key AS "storageKey" FROM platform.training_material_assets
    WHERE organization_id=${org} AND material_id=${material} AND id=${id}`);
  return row;
}
async function expectDenied(promise) {
  await assert.rejects(promise, (error) => error?.status === 404 || error?.statusCode === 404);
}

let scanner;
let queue;
const uploaded = [];
try {
  await makeMaterial(orgA, categoryA, materialA, 'Synthetic PDF material A');
  await makeMaterial(orgB, categoryB, materialB, 'Synthetic PDF material B');
  scanner = new ClamAvPrivatePdfScanner();
  queue = new PrivatePdfScanQueue(database, scanner);
  await queue.onModuleInit();
  await assert.rejects(upload(orgA, materialA, 'Disguised synthetic file', Buffer.from('not a PDF')),
    /assinatura PDF reconhecida/);
  await assert.rejects(upload(orgA, materialA, 'Oversize synthetic file', Buffer.alloc(20 * 1024 * 1024 + 1)), /20 MiB/);

  const clean = await upload(orgA, materialA, 'Clean synthetic PDF', await validPdf());
  uploaded.push({ org: orgA, material: materialA, asset: clean.id });
  assert.equal(clean.state, 'pending_scan');
  await expectDenied(library.adminAsset(orgA, materialA, clean.id, false));
  await expectDenied(library.assetData(orgB, materialA, clean.id));
  await assert.rejects(library.changeState(orgA, actor, materialA, 1, 'publish'), /aprovação/);
  assert.equal(await queue.processOne(), true);
  assert.equal((await state(orgA, materialA, clean.id)).state, 'approved');
  const allowed = await library.adminAsset(orgA, materialA, clean.id, false);
  assert.equal(allowed.type, 'application/pdf');
  allowed.stream.destroy();
  await library.changeState(orgA, actor, materialA, 1, 'publish');

  await library.changeState(orgA, actor, materialA, 2, 'unpublish');
  const malformed = await upload(orgA, materialA, 'Malformed synthetic PDF',
    Buffer.from('%PDF-1.7\nnot a PDF document\n%%EOF\n'));
  uploaded.push({ org: orgA, material: materialA, asset: malformed.id });
  await queue.processOne();
  assert.equal((await state(orgA, materialA, malformed.id)).state, 'rejected');
  await expectDenied(library.adminAsset(orgA, materialA, malformed.id, false));

  const activeDoc = await PDFDocument.create();
  activeDoc.addPage();
  activeDoc.catalog.set(PDFName.of('OpenAction'), PDFName.of('GoTo'));
  const active = await upload(orgA, materialA, 'Active content synthetic PDF', Buffer.from(await activeDoc.save()));
  uploaded.push({ org: orgA, material: materialA, asset: active.id });
  await queue.processOne();
  assert.equal((await state(orgA, materialA, active.id)).state, 'rejected');
  assert.equal((await state(orgA, materialA, active.id)).error, 'unsupported_pdf_content');
  const embeddedDoc = await PDFDocument.create();
  embeddedDoc.addPage();
  await embeddedDoc.attach(Buffer.from('synthetic harmless attachment'), 'synthetic.txt');
  const embedded = await upload(orgA, materialA, 'Embedded file synthetic PDF', Buffer.from(await embeddedDoc.save()));
  uploaded.push({ org: orgA, material: materialA, asset: embedded.id });
  await queue.processOne();
  assert.equal((await state(orgA, materialA, embedded.id)).state, 'rejected');
  assert.equal((await state(orgA, materialA, embedded.id)).error, 'unsupported_pdf_content');

  const eicar = Buffer.from('X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*');
  assert.equal(await scanner.scanBytes(eicar), 'rejected');

  const unavailablePdf = await upload(orgB, materialB, 'Scanner unavailable synthetic PDF', await validPdf());
  uploaded.push({ org: orgB, material: materialB, asset: unavailablePdf.id });
  process.env.CLAMAV_HOST = '127.0.0.1'; process.env.CLAMAV_PORT = '1';
  await new PrivatePdfScanQueue(database, new ClamAvPrivatePdfScanner()).processOne();
  assert.equal((await state(orgB, materialB, unavailablePdf.id)).state, 'scan_failure');
  assert.equal((await state(orgB, materialB, unavailablePdf.id)).error, 'scanner_unavailable');
  assert.equal(await library.retryPdfScan(orgB, materialB, unavailablePdf.id).then((row) => row.state), 'pending_scan');
  process.env.CLAMAV_HOST = 'clamav'; process.env.CLAMAV_PORT = '3310';
  await new PrivatePdfScanQueue(database, new ClamAvPrivatePdfScanner()).processOne();
  assert.equal((await state(orgB, materialB, unavailablePdf.id)).state, 'approved');

  const server = createServer((socket) => { socket.on('data', () => {}); });
  await new Promise((resolve) => server.listen(0, '0.0.0.0', resolve));
  const timeoutPdf = await upload(orgB, materialB, 'Scanner timeout synthetic PDF', await validPdf());
  uploaded.push({ org: orgB, material: materialB, asset: timeoutPdf.id });
  process.env.CLAMAV_HOST = '127.0.0.1'; process.env.CLAMAV_PORT = String(server.address().port);
  process.env.CLAMAV_SCAN_TIMEOUT_MS = '150';
  await new PrivatePdfScanQueue(database, new ClamAvPrivatePdfScanner()).processOne();
  assert.equal((await state(orgB, materialB, timeoutPdf.id)).error, 'scanner_timeout');
  server.close();
  process.env.CLAMAV_HOST = 'clamav'; process.env.CLAMAV_PORT = '3310'; process.env.CLAMAV_SCAN_TIMEOUT_MS = '45000';
  await library.retryPdfScan(orgB, materialB, timeoutPdf.id);
  await new PrivatePdfScanQueue(database, new ClamAvPrivatePdfScanner()).processOne();
  assert.equal((await state(orgB, materialB, timeoutPdf.id)).state, 'approved');

  const racePdf = await upload(orgA, materialA, 'Concurrent removal synthetic PDF', await validPdf());
  uploaded.push({ org: orgA, material: materialA, asset: racePdf.id });
  let entered;
  const isScanning = new Promise((resolve) => { entered = resolve; });
  let release;
  const blocked = new Promise((resolve) => { release = resolve; });
  const blockingScanner = { inspectAndScan: async () => { entered(); await blocked; return 'approved'; } };
  const racingQueue = new PrivatePdfScanQueue(database, blockingScanner);
  const work = racingQueue.processOne();
  await isScanning;
  assert.equal((await library.removeAsset(orgA, actor, materialA, racePdf.id, 1)).cleanupPending, true);
  assert.equal((await library.removeAsset(orgA, actor, materialA, racePdf.id, 1)).cleanupPending, true);
  release();
  await work;
  assert.ok((await state(orgA, materialA, racePdf.id)).removed);
  await expectDenied(library.adminAsset(orgA, materialA, racePdf.id, false));
  await queue.processOne();
  assert.equal((await state(orgA, materialA, racePdf.id)).cleanupPending, false);
  assert.equal(await queue.storage.exists((await state(orgA, materialA, racePdf.id)).storageKey), false);
  assert.equal(await queue.processOne(), false);

  const cleanupRetry = await upload(orgB, materialB, 'Cleanup retry synthetic PDF', await validPdf());
  uploaded.push({ org: orgB, material: materialB, asset: cleanupRetry.id });
  const storageDelete = queue.storage.delete.bind(queue.storage);
  queue.storage.delete = async () => { throw new Error('synthetic transient storage failure'); };
  await library.removeAsset(orgB, actor, materialB, cleanupRetry.id, 1);
  await queue.processOne();
  assert.equal((await state(orgB, materialB, cleanupRetry.id)).cleanupPending, true);
  queue.storage.delete = storageDelete;
  await db.execute(sql`UPDATE platform.training_material_assets SET pdf_cleanup_lease_until=now()
    WHERE organization_id=${orgB} AND material_id=${materialB} AND id=${cleanupRetry.id}`);
  await queue.processOne();
  assert.equal((await state(orgB, materialB, cleanupRetry.id)).cleanupPending, false);
  assert.equal(await queue.storage.exists((await state(orgB, materialB, cleanupRetry.id)).storageKey), false);
  console.log('Private PDF security integration passed: size and disguised-file rejection; valid approval; malformed, active content and embedded file rejection; EICAR test detection; scanner unavailable, timeout and retries; quarantine denial; publication gate; organization isolation; idempotent removal; concurrent removal; stale-job denial; retryable file cleanup.');
} catch (error) {
  console.error('Private PDF security integration failed:', error);
  throw error;
} finally {
  process.env.CLAMAV_HOST = 'clamav'; process.env.CLAMAV_PORT = '3310'; process.env.CLAMAV_SCAN_TIMEOUT_MS = '45000';
  for (const record of uploaded) {
    try { await library.removeAsset(record.org, actor, record.material, record.asset, 1); } catch { /* already removed */ }
  }
  await db.execute(sql`DELETE FROM platform.training_material_assets WHERE organization_id = ANY(${orgArray})`);
  await db.execute(sql`DELETE FROM platform.training_materials WHERE organization_id = ANY(${orgArray})`);
  await db.execute(sql`DELETE FROM platform.training_library_categories WHERE organization_id = ANY(${orgArray})`);
  const { rows: [remaining] } = await db.execute(sql`SELECT
    (SELECT count(*)::int FROM platform.training_material_assets WHERE organization_id=ANY(${orgArray}))+
    (SELECT count(*)::int FROM platform.training_materials WHERE organization_id=ANY(${orgArray}))+
    (SELECT count(*)::int FROM platform.training_library_categories WHERE organization_id=ANY(${orgArray})) AS count`);
  assert.equal(Number(remaining.count), 0);
  await rm(root, { recursive: true, force: true });
  await database.onApplicationShutdown();
}
