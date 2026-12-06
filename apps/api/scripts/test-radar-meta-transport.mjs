import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { test } from "node:test";
import { MetaWhatsAppTransport, metaWhatsAppConfig, validMetaSignature } from "../src/modules/automotive/radar/meta-whatsapp.ts";

const config = { version: "v27.0", phoneNumberId: "98765", accessToken: "synthetic-test-token" };
const input = {
  recipient: "+5511999990091", candidateKey: "fixture",
  template: { name: "radar_exato", locale: "pt_BR", parameters: ["Carro sintético", "2024", "R$ 10.000,00", "https://example.test/veiculos/teste/"] },
};
test("treats missing or malformed Meta settings as unavailable", () => {
  assert.equal(metaWhatsAppConfig({}), null);
  assert.equal(metaWhatsAppConfig({ RADAR_PUBLIC_ORIGIN: "" }), null);
  assert.equal(metaWhatsAppConfig({ RADAR_PUBLIC_ORIGIN: "not a URL" }), null);
});

test("signatures cover the exact raw bytes", () => {
  const raw = Buffer.from('{"entry": []}');
  const secret = "synthetic-test-secret";
  const signed = "sha256=" + createHmac("sha256", secret).update(raw).digest("hex");
  assert.equal(validMetaSignature(raw, signed, secret), true);
  assert.equal(validMetaSignature(Buffer.from('{"entry":[]}'), signed, secret), false);
  assert.equal(validMetaSignature(raw, "sha256=123", secret), false);
});

test("builds the official template request and returns acceptance only", async () => {
  const transport = new MetaWhatsAppTransport(config, async (url, options) => {
    assert.equal(url, "https://graph.facebook.com/v27.0/98765/messages");
    assert.equal(options.redirect, "error");
    const body = JSON.parse(options.body);
    assert.equal(body.to, "5511999990091");
    assert.equal(body.type, "template");
    assert.equal(body.biz_opaque_callback_data, "fixture");
    assert.deepEqual(body.template.components[0].parameters.map(item => item.text), input.template.parameters);
    assert.equal(body.template.components[1].parameters[0].payload, "RADAR_STOP");
    return Response.json({ messages: [{ id: "wamid.synthetic" }] });
  });
  assert.deepEqual(await transport.sendTemplate(input), { outcome: "accepted", providerMessageId: "wamid.synthetic" });
});

test("retries rate limiting and keeps uncertain responses ambiguous", async () => {
  const reply = status => new MetaWhatsAppTransport(config, async () => new Response(null, { status, headers: { "Retry-After": "60" } }));
  const retry = await reply(429).sendTemplate(input);
  assert.equal(retry.outcome, "retryable");
  assert.ok(retry.retryAfter.getTime() >= Date.now() + 59000);
  assert.equal((await reply(503).sendTemplate(input)).outcome, "unknown");
  assert.equal((await reply(400).sendTemplate(input)).outcome, "rejected");
  assert.equal((await new MetaWhatsAppTransport(config, async () => { throw Error("timeout"); }).sendTemplate(input)).outcome, "unknown");
});
