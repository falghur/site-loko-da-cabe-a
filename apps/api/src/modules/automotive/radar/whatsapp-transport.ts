export type WhatsAppTemplate = {
  name: string;
  locale: string;
  parameters: readonly string[];
};

export type WhatsAppDeliveryUpdate = {
  providerMessageId: string;
  status: "accepted" | "sent" | "delivered" | "read" | "failed";
  occurredAt: Date;
};

export type WhatsAppSendResult =
  | { outcome: "accepted"; providerMessageId: string }
  | { outcome: "retryable"; retryAfter?: Date }
  | { outcome: "rejected" | "unknown" };

export interface WhatsAppTransport {
  sendTemplate(input: {
    recipient: string;
    template: WhatsAppTemplate;
    candidateKey: string;
  }): Promise<WhatsAppSendResult>;
}

export type WhatsAppInboundEvent =
  | { kind: "delivery"; update: WhatsAppDeliveryUpdate }
  | { kind: "opt_out"; recipient: string; occurredAt: Date }
  | { kind: "verification"; recipient: string; challengeResponse: string; occurredAt: Date };

export type WhatsAppMessageLimits = {
  daily: number;
  monthly: number;
};
