# Base para lembretes por e-mail

A API tem um modelo de lembrete em texto e uma interface de transporte. Para conferir o texto com dados fictícios:

```bash
docker compose exec -T -w /workspace/apps/api api node --import tsx src/core/email/preview.ts
```

A prévia não abre conexões com serviços de e-mail. A integração poderá usar um servidor SMTP ou a API de um provedor transacional. Antes de ativar o envio, é preciso definir remetente, destinatário autorizado (por exemplo, o responsável financeiro), regras de antecedência, horário por escola e limite de tentativas. As credenciais devem ficar na configuração privada do servidor.

A etapa de envio deve verificar a cobrança e as preferências imediatamente antes do disparo, usar uma chave de deduplicação por cobrança e lembrete e registrar resultado, horário e referência do provedor sem registrar o corpo ou a credencial. Contas de menores não devem ser usadas automaticamente como destinatárias. Testes devem rodar com transporte local ou simulado.
