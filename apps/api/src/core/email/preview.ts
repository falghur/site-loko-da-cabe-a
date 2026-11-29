import { paymentReminder } from "./payment-reminder.js";

const preview = paymentReminder({
  to: "destinatario@example.test",
  schoolName: "Escola de exemplo",
  dueDate: "2030-01-20",
});
console.log(preview.subject + "\n\n" + preview.text);
