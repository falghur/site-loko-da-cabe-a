import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { ConflictException, HttpException, NotFoundException } from "@nestjs/common";
import { DatabaseService } from "../src/core/database/database.service.ts";
import { AutomotiveContacts } from "../src/modules/automotive/contacts/service.ts";
import { publicLeadInput, settingsInput } from "../src/modules/automotive/contacts/contracts.ts";

if (process.env.NODE_ENV !== "test" || process.env.PLATFORM_DB_CLUSTER !== "test") {
  throw new Error("Integração Automotive contacts aceita somente os bancos Compose _test.");
}

const database = new DatabaseService();
const contacts = new AutomotiveContacts(database);
const organizationId = randomUUID();
const otherOrganizationId = randomUUID();
const actorId = randomUUID();

function settings(revision, interestEnabled) {
  return settingsInput.parse({
    commercialName: "Agência de teste",
    whatsappNumber: "+55 (11) 99999-1111",
    telephone: null,
    email: "COMERCIAL@EXAMPLE.TEST",
    address: null,
    businessHours: "",
    instagramProfile: null,
    whatsappTemplate: "Olá, {vehicle}. Situação: {status}. {url}",
    interestEnabled,
    revision,
  });
}

function lead(overrides = {}) {
  return publicLeadInput.parse({
    organizationId,
    submissionKey: randomUUID(),
    vehicleSlug: null,
    name: "Contato de teste",
    phone: "+55 (11) 98888-2222",
    email: "VISITANTE@EXAMPLE.TEST",
    message: "Quero mais informações.",
    privacyAccepted: true,
    ...overrides,
  });
}

function hasStatus(error, status) {
  return error instanceof HttpException && error.getStatus() === status;
}

try {
  assert.equal(await contacts.settings(organizationId), null);
  assert.equal(await contacts.publicSettings(organizationId), null);
  await assert.rejects(() => contacts.submit(lead()), (error) => hasStatus(error, 409));

  const disabled = await contacts.saveSettings(organizationId, actorId, settings(0, false));
  assert.equal(disabled.revision, 1);
  assert.equal(disabled.email, "comercial@example.test");
  await assert.rejects(() => contacts.submit(lead()), (error) => hasStatus(error, 409));

  const publicConfiguration = await contacts.publicSettings(organizationId);
  assert.equal(publicConfiguration.commercialName, "Agência de teste");
  assert.equal(publicConfiguration.whatsappNumber, "+5511999991111");
  assert.equal("organizationId" in publicConfiguration, false);
  assert.equal("revision" in publicConfiguration, false);
  assert.equal("updatedBy" in publicConfiguration, false);

  const enabled = await contacts.saveSettings(organizationId, actorId, settings(1, true));
  assert.equal(enabled.revision, 2);
  await assert.rejects(() => contacts.saveSettings(organizationId, actorId, settings(1, true)), (error) => error instanceof ConflictException);

  const hiddenByHoneypot = await contacts.submit(lead({ honeypot: "preenchido por robô" }));
  assert.deepEqual(hiddenByHoneypot, { accepted: true });
  await assert.rejects(() => contacts.submit({ ...lead(), privacyAccepted: false }), (error) => hasStatus(error, 400));
  await assert.rejects(() => contacts.submit(lead({ vehicleSlug: "rascunho-inexistente" })), (error) => error instanceof NotFoundException);

  const submitted = lead();
  const duplicateSubmissions = await Promise.allSettled([contacts.submit(submitted), contacts.submit(submitted)]);
  assert.equal(duplicateSubmissions.filter((result) => result.status === "fulfilled").length, 1);
  assert.equal(duplicateSubmissions.filter((result) => result.status === "rejected" && result.reason instanceof ConflictException).length, 1);
  const records = await contacts.list(organizationId, { page: 1, pageSize: 20, search: "contato de teste" });
  assert.equal(records.total, 1);
  assert.equal(records.items[0].email, "visitante@example.test");
  assert.equal((await contacts.list(otherOrganizationId, { page: 1, pageSize: 20 })).total, 0);

  const id = records.items[0].id;
  const initialDetail = await contacts.detail(organizationId, id);
  assert.equal(initialDetail.status, "new");
  assert.equal(initialDetail.events.length, 1);
  assert.equal(initialDetail.events[0].event, "submitted");
  await assert.rejects(() => contacts.detail(otherOrganizationId, id), (error) => error instanceof NotFoundException);

  const updates = await Promise.allSettled([
    contacts.change(organizationId, id, actorId, { revision: 1, status: "in_progress", internalObservations: "Contato iniciado." }),
    contacts.change(organizationId, id, actorId, { revision: 1, status: "completed", internalObservations: null }),
  ]);
  assert.equal(updates.filter((result) => result.status === "fulfilled").length, 1);
  assert.equal(updates.filter((result) => result.status === "rejected" && result.reason instanceof ConflictException).length, 1);
  const current = await contacts.detail(organizationId, id);
  assert.equal(current.revision, 2);
  assert.equal(current.events.length, 2);
  assert.equal((await contacts.list(organizationId, { page: 1, pageSize: 20, status: current.status })).total, 1);

  for (let attempt = 0; attempt < 5; attempt++) {
    await contacts.submit(lead({ phone: "+55 (11) 97777-3333" }));
  }
  await assert.rejects(() => contacts.submit(lead({ phone: "+55 (11) 97777-3333" })), (error) => hasStatus(error, 429));

  console.log("Automotive contacts PostgreSQL: configuração, projeção pública, envio, idempotência, honeypot, limite, isolamento, auditoria e conflito concorrente aprovados.");
} finally {
  await database.onApplicationShutdown();
}
