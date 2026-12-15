import assert from "node:assert/strict";
import test from "node:test";
import { emailTransport } from "../src/core/email/transport.ts";

const production = {
  NODE_ENV: "production", EMAIL_TRANSPORT: "sendpulse", SENDPULSE_API_KEY: "mock",
  AUTOMOTIVE_EMAIL_FROM: "auto@example.test", MARTIAL_ARTS_EMAIL_FROM: "school@example.test",
};
const message = { to: "test@example.test", subject: "Teste", text: "Olá <teste> &\ntexto" };

test("SendPulse recebe remetente do negócio e HTML escapado", async () => {
  const transport = emailTransport("automotive", production, async (url, options) => {
    assert.equal(url, "https://api.sendpulse.com/smtp/emails");
    assert.equal(options.headers.get("authorization"), "Bearer mock");
    assert.equal(options.redirect, "error");
    const { email } = JSON.parse(options.body);
    assert.equal(email.from.email, production.AUTOMOTIVE_EMAIL_FROM);
    assert.deepEqual(email.to, [{ email: message.to }]);
    assert.equal(Buffer.from(email.html, "base64").toString(), "<p>Olá &lt;teste&gt; &amp;<br>texto</p>");
    return Response.json({ result: true, id: "example" });
  });
  assert.deepEqual(await transport.send(message), { providerMessageId: "example" });
});

test("Mailpit não recebe a chave do provedor", async () => {
  const env = { ...production, NODE_ENV: "development", EMAIL_TRANSPORT: "mailpit" };
  const transport = emailTransport("martialArts", env, async (url, options) => {
    assert.equal(url, "http://mailpit:8025/api/v1/send");
    assert.equal(options.headers.has("authorization"), false);
    assert.equal(JSON.parse(options.body).From.Email, production.MARTIAL_ARTS_EMAIL_FROM);
    return Response.json({ ID: "local" });
  });
  assert.equal((await transport.send(message)).providerMessageId, "local");
});

test("bloqueia ambiente indevido, configuração incompleta e cabeçalhos inválidos", async () => {
  for (const override of [{ NODE_ENV: "development" }, { NODE_ENV: "test" }, { EMAIL_TRANSPORT: "mailpit" },
    { SENDPULSE_API_KEY: "" }, { MARTIAL_ARTS_EMAIL_FROM: "" }, { EMAIL_TRANSPORT: "" }]) {
    assert.throws(() => emailTransport("martialArts", { ...production, ...override }));
  }
  const transport = emailTransport("martialArts", production, async () => Response.json({ result: true, id: "unexpected" }));
  await assert.rejects(transport.send({ ...message, subject: "Teste\r\nBcc: outro@example.test" }));
});

test("recusa falhas HTTP e respostas sem confirmação", async () => {
  for (const response of [new Response(null, { status: 429 }), Response.json({ result: false, id: "x" }), new Response("invalid")]) {
    await assert.rejects(emailTransport("automotive", production, async () => response).send(message));
  }
});
