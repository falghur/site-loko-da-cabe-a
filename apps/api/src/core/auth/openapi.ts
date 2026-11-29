const uuid = { type: "string", format: "uuid" };
const csrf = { type: "string" };
const json = (schema: object) => ({ "application/json": { schema } });
const errors = {
  "400": { description: "Corpo ou organização inválida" },
  "401": { description: "Credenciais ou sessão inválida" },
  "403": { description: "Ponte, origem, CSRF ou permissão rejeitada" },
  "503": { description: "Autenticação indisponível" },
};
const ssrSecurity = [{ authBridge: [], authSession: [] }];
const security = [...ssrSecurity, { authBridge: [], sharedAdminSession: [] }];
const csrfHeader = { name: "x-csrf-token", in: "header", required: true, schema: csrf };
const membership = {
  type: "object", required: ["id", "name", "role", "kind", "automotiveAccess", "permissions"],
  properties: {
    id: uuid, name: { type: "string" }, role: { type: "string" },
    kind: { enum: ["automotive", "martial_arts", null] }, automotiveAccess: { type: "boolean" }, permissions: { type: "array", items: { type: "string" } },
  },
};

export const authOpenApi = {
  securitySchemes: {
    authBridge: { type: "apiKey", in: "header", name: "x-auth-bridge", description: "Chave privada da ponte da origem correspondente" },
    authSession: { type: "apiKey", in: "cookie", name: "platform_auth_session", description: "Prefixo __Host- sob HTTPS" },
    sharedAdminSession: { type: "apiKey", in: "cookie", name: "platform_admin_auth_session" },
    sharedAdminChallenge: { type: "apiKey", in: "cookie", name: "platform_admin_auth_login" },
    authChallenge: { type: "apiKey", in: "cookie", name: "platform_auth_login", description: "Prefixo __Host- sob HTTPS" },
  },
  paths: {
    "/auth/managed-users": { get: {
      summary: "Listar acessos por empresa (administrador da plataforma)",
      security: [{ authBridge: [], sharedAdminSession: [] }],
      parameters: [
        { name: "organizationId", in: "query", schema: uuid },
        { name: "page", in: "query", schema: { type: "integer", minimum: 1, maximum: 10000, default: 1 } },
      ],
      responses: { "200": { description: "Empresas, perfis autorizados e contas vinculadas" }, ...errors },
    } },
    "/auth/managed-users/change": { post: {
      summary: "Criar conta, vincular conta existente ou alterar acesso (administrador da plataforma)",
      security: [{ authBridge: [], sharedAdminSession: [] }],
      parameters: [csrfHeader],
      requestBody: { required: true, content: json({ oneOf: [
        { type: "object", required: ["action", "organizationId", "role", "email", "name", "password"],
          properties: { action: { const: "created" }, organizationId: uuid, role: { type: "string" }, email: { type: "string", format: "email" }, name: { type: "string" }, password: { type: "string", writeOnly: true } } },
        { type: "object", required: ["action", "organizationId", "role", "email"],
          properties: { action: { const: "linked" }, organizationId: uuid, role: { type: "string" }, email: { type: "string", format: "email" } } },
        { type: "object", required: ["action", "organizationId", "role", "userId", "active"],
          properties: { action: { const: "changed" }, organizationId: uuid, role: { type: "string" }, userId: uuid, active: { type: "boolean" } } },
      ] }) },
      responses: { "204": { description: "Acesso atualizado" }, "404": { description: "Conta ou vínculo indisponível" },
        "409": { description: "Conta ou vínculo duplicado" }, ...errors },
    } },
    "/auth/challenge": { get: {
      security: [{ authBridge: [] }],
      responses: { "200": { description: "Desafio CSRF e cookie", content: json({ type: "object", properties: { csrf } }) }, ...errors },
    } },
    "/auth/login": { post: {
      security: [{ authBridge: [], authChallenge: [] }, { authBridge: [], sharedAdminChallenge: [] }],
      parameters: [csrfHeader],
      requestBody: { required: true, content: json({
        type: "object", required: ["email", "password"], properties: {
          email: { type: "string", format: "email" }, password: { type: "string", writeOnly: true }, organizationId: uuid,
        },
      }) },
      responses: { "200": { description: "Sessão criada e cookie emitido" }, "429": { description: "Limite de tentativas" }, ...errors },
    } },
    "/auth/me": { get: {
      security,
      responses: { "200": { description: "Identidade atual e token CSRF de sessão", content: json({
        type: "object", properties: {
          id: uuid, name: { type: "string" }, email: { type: "string", format: "email" },
          platformAdmin: { type: "boolean" }, organization: { anyOf: [membership, { type: "null" }] }, csrf,
        },
      }) }, ...errors },
    } },
    "/auth/organizations": { get: {
      security,
      responses: { "200": { description: "Vínculos ativos do usuário", content: json({ type: "array", items: membership }) }, ...errors },
    } },
    "/auth/organization/select": { post: {
      security,
      parameters: [csrfHeader],
      requestBody: { required: true, content: json({ type: "object", required: ["organizationId"], properties: { organizationId: uuid } }) },
      responses: { "204": { description: "Organização selecionada" }, ...errors },
    } },
    "/auth/automotive/{organizationId}": { get: {
      security: ssrSecurity,
      parameters: [{ name: "organizationId", in: "path", required: true, schema: uuid }],
      responses: { "200": { description: "Contexto SSR autorizado para o Automotive" }, ...errors },
    } },
    "/auth/logout": { post: {
      security,
      parameters: [csrfHeader],
      responses: { "204": { description: "Sessão revogada e cookie removido" }, ...errors },
    } },
  },
};
