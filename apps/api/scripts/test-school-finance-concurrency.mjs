import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { ConflictException } from "@nestjs/common";
import { DatabaseService } from "../src/core/database/database.service.ts";
import { Students } from "../src/modules/martial-arts/students/service.ts";
import { Finance } from "../src/modules/martial-arts/finance/service.ts";

if (process.env.NODE_ENV !== "test" || process.env.PLATFORM_DB_CLUSTER !== "test") {
  throw new Error("O teste de concorrência financeira exige PostgreSQL _test.");
}

const database = new DatabaseService();
const students = new Students(database);
const finance = new Finance(database);
const organizationId = randomUUID();
const actorId = randomUUID();

try {
  const student = await students.save(organizationId, null, actorId, {
    revision: 0,
    fullName: "Fixture de concorrência financeira",
    preferredName: null,
    dateOfBirth: "2000-01-01",
    phone: null,
    email: null,
    enrollmentDate: null,
    emergencyContact: null,
    observations: null,
    status: "active",
  });
  const charge = await finance.issue(organizationId, actorId, {
    studentId: student.id,
    kind: "other",
    description: "Fixture concorrente",
    originalCents: 1_000,
    discountCents: 0,
    discountReason: null,
    dueDate: "2026-12-01",
  });

  const payments = await Promise.allSettled([
    finance.pay(organizationId, charge.id, actorId, {
      revision: 1, amountCents: 700, date: "2026-11-28", method: "pix", reference: null, notes: null,
    }),
    finance.pay(organizationId, charge.id, actorId, {
      revision: 1, amountCents: 700, date: "2026-11-28", method: "pix", reference: null, notes: null,
    }),
  ]);
  assert.equal(payments.filter(({ status }) => status === "fulfilled").length, 1);
  assert.equal(payments.filter((result) => result.status === "rejected" && result.reason instanceof ConflictException).length, 1);

  const afterPayment = await finance.chargeDetail(organizationId, charge.id);
  assert.equal(afterPayment.charge.revision, 2);
  assert.equal(afterPayment.payments.length, 1);
  assert.equal(afterPayment.payments[0].amountCents, "700");
  const paymentId = afterPayment.payments[0].id;

  const reversals = await Promise.allSettled([
    finance.reverse(organizationId, paymentId, actorId, { revision: 2, reason: "Estorno concorrente de teste." }),
    finance.reverse(organizationId, paymentId, actorId, { revision: 2, reason: "Estorno concorrente de teste." }),
  ]);
  assert.equal(reversals.filter(({ status }) => status === "fulfilled").length, 1);
  assert.equal(reversals.filter((result) => result.status === "rejected" && result.reason instanceof ConflictException).length, 1);

  const afterReversal = await finance.chargeDetail(organizationId, charge.id);
  assert.equal(afterReversal.charge.revision, 3);
  assert.ok(afterReversal.payments[0].reversedAt);
  assert.equal((await finance.charges(organizationId, 1, student.id)).items[0].balanceCents, "1000");
  console.info("Financeiro concorrente: pagamento e estorno únicos, revisão e saldo preservados em PostgreSQL _test.");
} finally {
  await database.onApplicationShutdown();
}
