import sharp from 'sharp';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { StoreMedia } from '../src/modules/martial-arts/store/media.ts';
import { ImageProcessing } from '../src/core/media/image-processing.ts';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { sql } from '@platform/database';
import { DatabaseService } from '../src/core/database/database.service.ts';
import { Students } from '../src/modules/martial-arts/students/service.ts';
import { Finance } from '../src/modules/martial-arts/finance/service.ts';
import { StoreCatalog, productInput } from '../src/modules/martial-arts/store/catalog.ts';
import { StoreInventory } from '../src/modules/martial-arts/store/inventory.ts';
import { OrderSubmission } from '../src/modules/martial-arts/store/order-submission.ts';
import { OrderReservations } from '../src/modules/martial-arts/store/order-reservations.ts';
import { StoreSales } from '../src/modules/martial-arts/store/sales.ts';

assert.equal(process.env.NODE_ENV, 'test');
assert.equal(process.env.PLATFORM_DB_CLUSTER, 'test');
const database = new DatabaseService();
try {
  const { rows: [connection] } = await database.connections.martialArts.db.execute(sql`SELECT current_database() AS name`);
  assert.equal(connection.name, 'martial_arts_test');
  const org = randomUUID();
  const actor = randomUUID();
  const discipline = randomUUID();
  const catalog = new StoreCatalog(database);
  const inventory = new StoreInventory(database);
  const sales = new StoreSales(database);
  const finance = new Finance(database);
  const students = new Students(database);
  const student = await students.save(org, null, actor, {
    revision: 0, fullName: 'Aluno sintético', preferredName: null, dateOfBirth: '2000-01-01',
    phone: null, email: null, enrollmentDate: null, emergencyContact: null, observations: null, status: 'active',
  });
  const category = await catalog.createCategory(org, { name: 'Categoria sintética' });
  await database.connections.martialArts.db.execute(sql`
    INSERT INTO platform.disciplines (organization_id, id, slug, name, published)
    VALUES (${org}, ${discipline}, 'modalidade-sintetica', 'Modalidade sintética', true)
  `);
  const product = await catalog.createProduct(org, productInput.parse({
    categoryId: category.id, name: 'Produto sintético', slug: 'produto-sintetico',
    disciplineIds: [discipline], priceCents: 10000, publicOrderable: true, sellables: [{ sku: 'TESTE', attributes: {} }],
  }));
  const blocked = await catalog.createProduct(org, productInput.parse({
    categoryId: category.id, name: 'Produto sem SKU ativo', slug: 'produto-sem-sku-ativo',
    priceCents: 10000, sellables: [{ sku: 'TESTE-INATIVO', attributes: {} }],
  }));
  await catalog.updateSellable(org, blocked.id, blocked.sellables[0].id, {
    sku: 'TESTE-INATIVO', priceCents: null, minimum: 0, active: false, revision: 1,
  });
  await assert.rejects(() => catalog.visibility(org, blocked.id, { active: true, published: true, revision: 1 }),
    /Ative ao menos um SKU/);
  const id = product.sellables[0].id;
  await inventory.adjust(org, id, actor, { kind: 'entry', quantity: 1, reason: 'Teste', revision: 1 });
  const key = randomUUID();
  const sell = () => sales.counterSale(org, actor, key, 'pix', [{ id, quantity: 1, discountCents: 1000 }],
    student.id, 4000, 'Desconto de teste');
  const [sale, retry] = await Promise.all([sell(), sell()]);
  assert.equal(sale.id, retry.id);
  assert.equal(sale.netCents, '9000');
  assert.equal((await inventory.list(org, '', 1)).items.find(item => item.sku === 'TESTE').physical, 0);
  const charge = await finance.chargeDetail(org, sale.chargeId);
  assert.equal(charge.charge.kind, 'store');
  assert.equal(charge.payments.length, 1);
  assert.equal(charge.payments[0].amountCents, '4000');
  assert.equal((await sales.summary(org)).outstandingCents, '5000');
  assert.equal((await finance.report(org, '2000-01-01', '2099-01-01', '2099-01-01')).receivedStoreCents, '4000');
  const interval={from:'2000-01-01',to:'2099-01-01'};
  const received=async (allowed,kind='store')=>(await finance.report(org,interval.from,interval.to,interval.to,kind,allowed)).receivedCents;
  assert.equal(await received(true),'4000');
  const reverse = () => sales.reverse(org, sale.id, actor, 'Devolução de teste');
  const outcomes = await Promise.allSettled([reverse(), reverse()]);
  assert.equal(outcomes.filter(result => result.status === 'fulfilled').length, 1);
  assert.equal((await inventory.list(org, '', 1)).items.find(item => item.sku === 'TESTE').physical, 1);
  const reversed = await finance.chargeDetail(org, sale.chargeId);
  assert.ok(reversed.charge.cancelledAt);
  assert.ok(reversed.payments[0].reversedAt);
  assert.equal((await sales.summary(org)).receivedCents, '0');
  await database.connections.martialArts.db.execute(sql`
    INSERT INTO platform.school_settings (organization_id, name, published, updated_by)
    VALUES (${org}, 'Escola sintética', true, ${actor})
  `);
  const submission = new OrderSubmission(database);
  const orders = new OrderReservations(database);
  const request = {
    organizationId: org, submissionKey: randomUUID(), name: 'Cliente sintético',
    phone: '42999999999', honeypot: '', items: [{ id, quantity: 1 }],
  };
  await catalog.visibility(org, product.id, { active: true, published: true, revision: 1 });
  await assert.rejects(() => submission.submit(request), /Loja indisponível/);
  await catalog.publicSettings(org, true, 0);
  process.env.MEDIA_STORAGE_ROOT = await mkdtemp(join(tmpdir(), 'store-media-test-'));
  const media = new StoreMedia(database, new ImageProcessing());
  const pixels = await sharp({ create: { width: 64, height: 48, channels: 3, background: '#458060' } }).png().toBuffer();
  const { id: photo } = await media.upload(org, product.id, actor, 'Capa sintética', pixels, null);
  await media.update(org, product.id, photo, {
    alt: 'Capa sintética', displayOrder: 0, cover: true, remove: false, revision: 1,
  });
  const image = await media.image(org, photo, 'medium', true);
  const chunks = [];
  for await (const chunk of image.getStream()) chunks.push(chunk);
  const metadata = await sharp(Buffer.concat(chunks)).metadata();
  assert.equal(metadata.format, 'webp');
  assert.equal(metadata.exif, undefined);
  await assert.rejects(() => media.image(randomUUID(), photo, 'medium', true), /Imagem não encontrada/);
  const availableStock = (await inventory.list(org, '', 1)).items.find(item => item.sku === 'TESTE');
  await inventory.adjust(org, id, actor, { kind: 'adjustment', quantity: -availableStock.physical,
    reason: 'Ensaio de produto esgotado', revision: availableStock.revision });
  const { items: [publicItem] } = await catalog.publicProducts(org, '', 1);
  assert.equal(publicItem.photos[0].id, photo);
  assert.equal(publicItem.photos[0].alt, 'Capa sintética');
  assert.deepEqual(publicItem.disciplines, [{ id: discipline, name: 'Modalidade sintética' }]);
  assert.equal((await catalog.publicProducts(org, '', 1, undefined, undefined, discipline)).items[0].id, product.id);
  assert.equal((await catalog.publicProducts(org, '', 1, undefined, undefined, randomUUID())).items.length, 0);
  assert.equal(publicItem.variations[0].sku, undefined);
  assert.equal(publicItem.variations[0].status, 'out', 'Produto público esgotado permanece visível como indisponível');
  assert.equal((await catalog.publicProducts(randomUUID(), '', 1)).items.length, 0);
  const emptyStock = (await inventory.list(org, '', 1)).items.find(item => item.sku === 'TESTE');
  await inventory.adjust(org, id, actor, { kind: 'entry', quantity: 1,
    reason: 'Restaurar estoque do ensaio', revision: emptyStock.revision });
  await catalog.visibility(org, product.id, { active: true, published: false, revision: 2 });
  assert.equal((await catalog.publicProducts(org, '', 1)).items.length, 0);
  await assert.rejects(() => media.image(org, photo, 'medium', true), /Imagem não encontrada/);
  await catalog.visibility(org, product.id, { active: true, published: true, revision: 3 });
  const [first, duplicate] = await Promise.all([submission.submit(request), submission.submit(request)]);
  assert.equal(first.reference, duplicate.reference);
  const second = await submission.submit({ ...request, submissionKey: randomUUID() });
  assert.equal((await inventory.list(org, '', 1)).items.find(item => item.sku === 'TESTE').reserved, 0);
  const references = [first.reference, second.reference];
  const confirmations = await Promise.allSettled(references.map(ref => orders.transition(org, ref, actor, 1, 'confirm')));
  assert.equal(confirmations.filter(result => result.status === 'fulfilled').length, 1);
  const winner = confirmations.findIndex(result => result.status === 'fulfilled');
  await orders.transition(org, references[winner], actor, 2, 'cancel');
  assert.equal((await inventory.list(org, '', 1)).items.find(item => item.sku === 'TESTE').available, 1);
  const remaining = references[1 - winner];
  await orders.transition(org, remaining, actor, 1, 'confirm');
  const conversions = await Promise.all([1, 2].map(() => sales.convertPaidOrder(org, remaining, actor, 2, 'pix')));
  assert.equal(conversions[0].id, conversions[1].id);
  assert.equal(await received(false),'0');
  assert.equal(await received(true),conversions[0].netCents);
  assert.equal(await received(true,'recurring'),'0');
  const ledger=await finance.cash(org,interval,true);
  assert.equal(BigInt(ledger.store),BigInt(conversions[0].netCents)+4000n);
  assert.equal(ledger.reversals,'4000');
  const finalStock = (await inventory.list(org, '', 1)).items.find(item => item.sku === 'TESTE');
  assert.equal(finalStock.physical, 0);
  assert.equal(finalStock.reserved, 0);
  const inquiry = { ...request, submissionKey: randomUUID(), availabilityInquiry: true };
  const { reference } = await submission.submit(inquiry);
  assert.equal((await submission.submit(inquiry)).reference, reference);
  assert.equal((await orders.detail(org, reference)).availabilityInquiry, true);
  assert.equal((await orders.summary(org)).availabilityInquiries, 1);
  assert.equal((await orders.detail(org, reference)).reservationExpiresAt, null);
  await assert.rejects(() => orders.detail(randomUUID(), reference), /não encontrado/);
  await assert.rejects(() => orders.transition(org, reference, actor, 1, 'confirm'), /reserva/);
  await assert.rejects(() => sales.convertPaidOrder(org, reference, actor, 1, 'pix'));
  assert.equal((await inventory.list(org, '', 1)).items.find(item => item.sku === 'TESTE').reserved, 0);
  await inventory.adjust(org,id,actor,{kind:'entry',quantity:1,reason:'Reposição sintética',revision:finalStock.revision});
  const converted = await orders.transition(org, reference, actor, 1, 'confirm');
  assert.equal(converted.status, 'confirmed');
  assert.equal((await inventory.list(org, '', 1)).items.find(item => item.sku === 'TESTE').reserved, 1);
  await sales.reverse(org,conversions[0].id,actor,'Estorno de teste');
  assert.equal(await received(true),'0');
  assert.equal((await finance.cash(org,interval,true)).reversals,ledger.store);
  console.log('Loja: venda idempotente, desconto, cobrança, pagamento parcial e estorno, pedidos idempotentes, concorrência de reservas, cancelamento e conversão verificados.');
} finally {
  await database.onApplicationShutdown();
}
