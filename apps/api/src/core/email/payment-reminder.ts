export type EmailMessage = { to: string; subject: string; text: string };

export interface EmailTransport {
  send(message: EmailMessage): Promise<{ providerMessageId: string }>;
}

export function paymentReminder({ to, schoolName, dueDate }: { to: string; schoolName: string; dueDate: string }): EmailMessage {
  const [year, month, day] = dueDate.split("-");
  return {
    to,
    subject: "Lembrete de vencimento",
    text: [
      "Olá,",
      "",
      `Este é um lembrete da escola ${schoolName} sobre um vencimento em ${day}/${month}/${year}.`,
      "Em caso de dúvidas, fale com a equipe da escola pelos canais que você já utiliza.",
    ].join("\n"),
  };
}
