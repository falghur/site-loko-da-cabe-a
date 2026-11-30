import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { DatabaseService } from '../src/core/database/database.service.ts';
import { AutomotiveExpansion } from '../src/modules/automotive/commercial/expansion.ts';

if (process.env.NODE_ENV !== 'test' || process.env.PLATFORM_DB_CLUSTER !== 'test') throw Error('Somente bancos _test.');
const db = new DatabaseService();
const service = new AutomotiveExpansion(db, null, null, null);
const org = randomUUID(), other = randomUUID(), actor = randomUUID();
try {
  await service.saveSettings(org, actor, { revision: 0, enabled: true, weekdays: [1,2,3,4,5,6,7], openingTime: '00:00', closingTime: '23:59', durationMinutes: 60, noticeHours: 0, advanceDays: 30, capacity: 1, blockedDates: [] });
  const when = new Date(Date.now() + 3 * 86400000);
  const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(when);
  const desiredAt = `${date}T12:00:00-03:00`;
  const input = { submissionKey: randomUUID(), name: 'Fixture', phone: '+5542999999999', email: null, purpose: 'store', vehicleId: null, vehicleSlug: null, upcomingArrivalId: null, desiredAt, observations: null, privacyAccepted: true, honeypot: '' };
  await service.submitVisit(org, input);
  await service.submitVisit(org, input);
  await service.submitVisit(org, { ...input, submissionKey: randomUUID() });
  const list = await service.appointments(org, {});
  assert.equal(list.items.length, 2);
  assert.equal((await service.appointments(other, {})).items.length, 0);
  const results = await Promise.allSettled(list.items.map(item => service.changeAppointment(org, item.id, actor, { revision: 1, status: 'confirmed' })));
  assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
  assert.equal(results.filter(result => result.status === 'rejected').length, 1);
  const confirmed = results.find(result => result.status === 'fulfilled').value;
  await service.changeAppointment(org, confirmed.id, actor, { revision: 2, status: 'cancelled' });
  const pending = list.items.find(item => item.id !== confirmed.id);
  await service.changeAppointment(org, pending.id, actor, { revision: 1, status: 'confirmed' });
  await assert.rejects(() => service.changeAppointment(other, pending.id, actor, { revision: 2, status: 'completed' }));
  await assert.rejects(() => service.changeAppointment(org, confirmed.id, actor, { revision: 3, status: 'completed' }));
  await assert.rejects(() => service.submitVisit(org, { ...input, submissionKey: randomUUID(), desiredAt: '2020-01-01T12:00:00-03:00' }));
  console.log('Visitas: idempotência, capacidade concorrente, cancelamento, transições e isolamento verificados em _test.');
} finally { await db.onApplicationShutdown(); }
