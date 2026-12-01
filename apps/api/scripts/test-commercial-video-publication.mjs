import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { DatabaseService } from '../src/core/database/database.service.ts';
import { VideoLibrary } from '../src/core/video/video.service.ts';
import { AutomotiveExpansion } from '../src/modules/automotive/commercial/expansion.ts';

if (process.env.NODE_ENV !== 'test' || process.env.PLATFORM_DB_CLUSTER !== 'test') throw Error('Somente bancos _test.');
const db = new DatabaseService(), videos = new VideoLibrary(db, null), service = new AutomotiveExpansion(db, null, videos, null);
const org = randomUUID(), other = randomUUID(), actor = randomUUID();
try {
  for (const business of ['automotive', 'martial-arts']) {
    const video = await videos.createExternal(business, org, actor, 'https://youtu.be/dQw4w9WgXcQ', { title: 'Fixture', description: null, transcript: null });
    assert.equal((await videos.list(business, org, true)).length, 0);
    await assert.rejects(() => videos.publish(business, org, video.id, actor, 1, true, false));
    await assert.rejects(() => videos.publish(business, other, video.id, actor, 1, true, true));
    const published = await videos.publish(business, org, video.id, actor, 1, true, true);
    assert.equal((await videos.list(business, org, true)).length, 1);
    assert.equal(published.category, 'institutional');
    assert.equal(published.galleryVisible, true);
    assert.equal(published.homepageVisible, false);
    assert.equal((await videos.list(business, org, true, { placement: 'homepage' })).length, 0);
    const category = business === 'automotive' ? 'vehicles' : 'krav_maga_bukan';
    const invalidCategory = business === 'automotive' ? 'krav_maga_bukan' : 'vehicles';
    await assert.rejects(() => videos.update(business, org, video.id, actor, published.revision, { category: invalidCategory }), /Categoria inválida/);
    const placement = await videos.update(business, org, video.id, actor, published.revision,
      { category, galleryVisible: false, homepageVisible: true, featured: false, displayOrder: 4 });
    assert.equal((await videos.list(business, org, true, { placement: 'gallery' })).length, 0);
    assert.equal((await videos.list(business, org, true, { placement: 'homepage' })).length, 1);
    assert.equal((await videos.list(business, org, true, { placement: 'homepage', category })).length, 1);
    assert.equal((await videos.list(business, org, true, { placement: 'homepage', category: 'institutional' })).length, 0);
    const featured = await videos.update(business, org, video.id, actor, placement.revision, { homepageVisible: false, featured: true });
    assert.equal((await videos.list(business, org, true, { placement: 'homepage' })).length, 1);
    const restored = await videos.update(business, org, video.id, actor, featured.revision,
      { galleryVisible: true, homepageVisible: false, featured: false });
    assert.equal((await videos.list(business, org, true, { placement: 'gallery' })).length, 1);
    assert.equal((await videos.list(business, org, true, { placement: 'homepage' })).length, 0);
    assert.equal((await videos.list(business, other, true)).length, 0);
    const promo = { revision: 0, enabled: true, eyebrow: 'Fixture', heading: 'Fixture', description: null, destinationUrl: 'http://localhost:4321/', ctaLabel: 'Conhecer', videoId: video.id };
    await assert.rejects(() => service.savePromotion(business, other, actor, promo));
    await service.savePromotion(business, org, actor, promo);
    assert.equal((await service.promotion(business, org, true)).videoId, video.id);
    assert.equal(await service.promotion(business, other, true), null);
    if (business === 'automotive') {
      const t = await videos.createTestimonial(org, actor, { videoId: video.id, title: 'Fixture', displayName: null, description: null });
      assert.equal((await videos.testimonials(org, true)).length, 0);
      await assert.rejects(() => videos.changeTestimonial(org, t.id, actor, { revision: 1, published: true, authorized: false }));
      await videos.changeTestimonial(org, t.id, actor, { revision: 1, published: true, authorized: true });
      assert.equal((await videos.testimonials(org, true)).length, 1);
      await videos.changeTestimonial(org, t.id, actor, { revision: 2, published: false });
      assert.equal((await videos.testimonials(org, true)).length, 0);
    }
    await service.savePromotion(business, org, actor, { ...promo, revision: 1, enabled: false });
    assert.equal(await service.promotion(business, org, true), null);
    await videos.publish(business, org, video.id, actor, restored.revision, false, false);
    assert.equal((await videos.list(business, org, true)).length, 0);
  }
  console.log('Vídeos externos, autorização, depoimentos, promoções e isolamento verificados em _test.');
} finally { await db.onApplicationShutdown(); }
