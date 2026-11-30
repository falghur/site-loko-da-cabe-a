import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { publicLeadInput, settingsInput } from "../src/modules/automotive/contacts/contracts.ts";

const settings = settingsInput.parse({ commercialName: "Comércio de teste", whatsappNumber: "+55 (11) 99999-1234", telephone: null,
  email: "ATENDIMENTO@EXAMPLE.TEST", address: null, businessHours: "", instagramProfile: "https://instagram.com/loja.teste",
  whatsappTemplate: "{vehicle} {status} {url}", interestEnabled: false, revision: 0 });
assert.equal(settings.whatsappNumber, "+5511999991234");
assert.equal(settings.email, "atendimento@example.test");
assert.equal(settings.revision, 0);
const branded = settingsInput.parse({ ...settings, whatsappNumber: null, branding: {
  headline: "  Compra e venda com clareza  ", supportingText: "  ", institutionalDescription: "Texto institucional.",
} });
assert.deepEqual(branded.branding, {
  headline: "Compra e venda com clareza", supportingText: null, institutionalDescription: "Texto institucional.",
});
assert.equal(settingsInput.safeParse({ ...settings, branding: { headline: "x", unsupported: "campo" } }).success, false);
assert.equal(settingsInput.parse({ ...settings, whatsappNumber: "11999991234" }).whatsappNumber, "+5511999991234");
assert.equal(settingsInput.safeParse({ ...settings, whatsappTemplate: "{command}" }).success, false);
assert.equal(settingsInput.safeParse({ ...settings, instagramProfile: "http://instagram.com/loja" }).success, false);

const lead = publicLeadInput.parse({ organizationId: randomUUID(), submissionKey: randomUUID(), vehicleSlug: null, name: " Pessoa ",
  phone: "+55 (11) 98888-1234", email: "LEAD@EXAMPLE.TEST", message: " Olá ", privacyAccepted: true });
assert.equal(lead.name, "Pessoa");
assert.equal(lead.phone, "+5511988881234");
assert.equal(lead.email, "lead@example.test");
assert.equal(lead.message, "Olá");
assert.equal(publicLeadInput.safeParse({ ...lead, privacyAccepted: false }).success, false);
assert.equal(publicLeadInput.parse({ ...lead, phone: "11988881234" }).phone, "+5511988881234");
assert.equal(publicLeadInput.safeParse({ ...lead, message: "x".repeat(2001) }).success, false);
console.info("Contratos de contatos Automotive: formatos, normalização e limites verificados.");
