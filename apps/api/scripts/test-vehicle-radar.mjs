import assert from "node:assert/strict";
import { test } from "node:test";
import { matchVehicle } from "../src/modules/automotive/radar/matching.ts";

const vehicle = {
  category: "car", brand: "Citroën", model: "C4", version: "  Shine  Pack ",
  modelYear: 2024, price: 8500000, mileage: 19000, transmission: "automatic",
  fuel: "flex", bodyType: "Sedã", publication: "published", status: "available", archivedAt: null,
};

test("exact matching normalizes names and applies inclusive numeric limits", () => {
  const criteria = {
    category: "car", brand: "citroen", model: "c4", version: "Shine Pack",
    minYear: 2024, maxYear: 2024, minPrice: 8500000, maxPrice: 8500000,
    maxMileage: 19000, transmission: "automatic", fuel: "flex", bodyType: "sedan",
  };
  assert.equal(matchVehicle(criteria, vehicle, false)?.kind, "EXACT");
  assert.equal(matchVehicle(criteria, { ...vehicle, price: null }, true), null);
  assert.equal(matchVehicle(criteria, { ...vehicle, price: 8500001 }, true), null);
  assert.equal(matchVehicle(criteria, { ...vehicle, model: null }, true), null);
});

test("similar matching requires consent and meaningful shared characteristics", () => {
  const criteria = { category: "car", brand: "Outra marca", transmission: "automatic", bodyType: "sedan" };
  assert.equal(matchVehicle(criteria, vehicle, false), null);
  const match = matchVehicle(criteria, vehicle, true);
  assert.equal(match?.kind, "SIMILAR");
  assert.ok(match.reasons.includes("Marca diferente da busca"));
  assert.equal(matchVehicle({ category: "car", brand: "Outra marca", maxPrice: 9000000, maxMileage: 20000 }, vehicle, true), null);
  for (const mismatched of [
    { category: "motorcycle" }, { transmission: "manual" }, { bodyType: "hatch" },
  ]) assert.equal(matchVehicle(criteria, { ...vehicle, ...mismatched }, true), null);
  for (const [key, value] of Object.entries({ minYear: 2025, maxYear: 2023, minPrice: 8500001,
    maxPrice: 8499999, maxMileage: 18999, fuel: "diesel" })) {
    assert.equal(matchVehicle({ ...criteria, [key]: value }, vehicle, true), null, key);
  }
});

test("unpublished, archived, sold and reserved vehicles are excluded", () => {
  for (const change of [
    { publication: "draft" }, { publication: "hidden" }, { archivedAt: new Date() },
    { status: "sold" }, { status: "reserved" },
  ]) assert.equal(matchVehicle({ category: "car", model: "C4" }, { ...vehicle, ...change }, true), null);
});

/** @implements {import("../src/modules/automotive/radar/whatsapp-transport.ts").WhatsAppTransport} */
class SimulatedWhatsAppTransport {
  accepted = new Map();

  async sendTemplate({ recipient, template, candidateKey }) {
    if (!recipient.startsWith("+55119999900") || !template.name.startsWith("synthetic_")) {
      throw new Error("Transport accepts synthetic fixtures only");
    }
    const providerMessageId = this.accepted.get(candidateKey) ?? "simulated-" + (this.accepted.size + 1);
    this.accepted.set(candidateKey, providerMessageId);
    return { outcome: "accepted", providerMessageId };
  }
}

test("the simulated transport is deterministic and performs no external delivery", async () => {
  const transport = new SimulatedWhatsAppTransport();
  const input = { recipient: "+5511999990000", template: { name: "synthetic_radar", locale: "pt_BR", parameters: [] },
    candidateKey: "organization/contact/vehicle" };
  const result = await transport.sendTemplate(input);
  assert.deepEqual(result, { outcome: "accepted", providerMessageId: "simulated-1" });
  assert.deepEqual(await transport.sendTemplate(input), result);
  assert.equal(transport.accepted.size, 1);
});
