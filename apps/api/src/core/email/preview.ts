import { emailTransport } from "./transport.js";
import { paymentReminder } from "./payment-reminder.js";

const preview = paymentReminder({
  to: "destinatario@example.test",
  schoolName: "Escola de exemplo",
  dueDate: "2030-01-20",
});
console.log(preview.subject + "\n\n" + preview.text);

if (process.argv.includes("--mailpit")) {
  if (process.env.EMAIL_TRANSPORT !== "mailpit") throw new Error("Prévia exclusiva do Mailpit.");
  await emailTransport("martialArts").send(preview);
  await emailTransport("automotive").send({
    to: preview.to, subject: "Teste local de e-mail", text: "Mensagem de teste da Guara Motors no Mailpit.",
  });
  console.log("Prévias enviadas ao Mailpit.");
}
