import { galleryChange, variantName } from "../media/contracts.js";
import { z } from "zod";
import {
  action, adminList, dashboardFilters, brandInput, catalogKind, catalogList, correction, draft,
  featureInput, modelInput, pagination, patch, publicList, publicOrg, slug, statusAction, uuid, vehicleFields,
} from "./contracts.js";
import { leadChangeInput, leadListQuery, publicLeadInput, settingsInput } from "../contacts/contracts.js";

const admin = "/admin/automotive/{organizationId}";
const publicPath = "/public/automotive/vehicles";
const spec = (schema: z.ZodType) => z.toJSONSchema(schema, { io: "input" });
const json = (schema: object) => ({ "application/json": { schema } });
const id = { type: "string", format: "uuid" };
const strings = { type: "array", items: { type: "string" } };
const query = (schema: z.ZodType) => {
  const { properties = {}, required = [] } = spec(schema);
  return Object.entries(properties).map(([name, schema]) => ({ name, in: "query", required: required.includes(name), schema }));
};
const path = (name: string, schema: object = id) => ({ name, in: "path", required: true, schema });
const csrf = { name: "x-csrf-token", in: "header", required: true, schema: { type: "string" } };
const error = json({ type: "object", required: ["erro"], properties: { erro: { type: "string" }, fields: strings } });
const errors = Object.fromEntries(Object.entries({
  400: "Dados inválidos", 401: "Sessão inválida", 403: "Acesso negado",
  404: "Registro indisponível", 409: "Conflito de dados ou de estado", 503: "Estoque indisponível",
}).map(([code, description]) => [code, { description, content: error }]));

const vehicle = spec(vehicleFields).properties;
const nullableText = { type: ["string", "null"] };
const adminVehicle = {
  type: "object", additionalProperties: false, properties: {
    ...vehicle, id, brand: nullableText, model: nullableText, stockCode: { type: "string" },
    revision: { type: "integer" }, status: spec(statusAction.shape.status),
    publication: { enum: ["draft", "published", "hidden"] }, featureIds: { type: "array", items: id },
    equipment: { type: "array", items: { type: "object", properties: { id, name: { type: "string" } } } },
    coverId: { type: ["string", "null"], format: "uuid" },
    createdAt: { type: "string", format: "date-time" }, updatedAt: { type: "string", format: "date-time" },
    soldAt: { ...nullableText, format: "date-time" }, publishedAt: { ...nullableText, format: "date-time" },
    archivedAt: { ...nullableText, format: "date-time" },
  },
};
const publicImageVariant = {
  type: "object", required: ["src", "width", "height"],
  properties: {
    src: { type: "string", format: "uri-reference" },
    width: { type: "integer" }, height: { type: "integer" },
  },
};
const publicPhotoProperties = { ...publicImageVariant.properties, alt: { type: "string" } };
const publicVehicle = {
  type: "object", additionalProperties: false, properties: {
    slug: spec(slug), category: { type: "string" }, demonstration: { const: false },
    brand: { type: "string" }, model: { type: "string" }, version: vehicle?.version,
    manufactureYear: { type: "integer" }, modelYear: { type: "integer" }, mileage: { type: "integer", minimum: 0 },
    color: { type: "string" }, fuel: vehicle?.fuel, transmission: vehicle?.transmission, engine: vehicle?.engine,
    bodyType: vehicle?.bodyType, doors: vehicle?.doors, displacementCc: vehicle?.displacementCc,
    price: { type: "integer", minimum: 1, maximum: Number.MAX_SAFE_INTEGER, description: "Centavos de BRL" },
    visit:{type:"string"},reduction:{type:["object","null"],properties:{previous:{type:"integer"},date:{type:"string"}}},
    transparency:{type:["object","null"]},
    description: { type: "string" }, status: spec(statusAction.shape.status),
    featured: { type: "boolean" }, features: strings,
    cover: { type: "object", required: ["id", "src", "alt", "width", "height"], properties: { id, ...publicPhotoProperties } },
    images: { type: "array", minItems: 1, items: {
      type: "object", required: ["src", "alt", "width", "height"], properties: {
        ...publicPhotoProperties, id, cover: { type: "boolean" },
        variants: { type: "object", required: ["main", "medium", "thumb"],
          properties: { main: publicImageVariant, medium: publicImageVariant, thumb: publicImageVariant } },
      },
    } },
    socialLinks: { type: "array", maxItems: 20, items: { type: "object", required: ["type", "url", "title"], properties: {
      type: { enum: ["instagram-post", "instagram-reel"] }, url: { type: "string", format: "uri" }, title: nullableText,
    } } },
  },
};
const historyState = {
  type: "object", required: ["status", "publication", "archived", "revision"],
  properties: {
    status: spec(statusAction.shape.status), publication: { enum: ["draft", "published", "hidden"] },
    archived: { type: "boolean" }, revision: { type: "integer" },
  },
};
const category = { type: "object", properties: {
  key: { type: "string" }, label: { type: "string" },
  requiresBody: { type: "boolean" }, requiresDisplacement: { type: "boolean" },
} };
const catalogEntry = { type: "object", properties: {
  id, name: { type: "string" }, active: { type: "boolean" },
  brandId: id, brand: { type: "string" }, category: nullableText, categories: strings,
} };
const catalogInput = { anyOf: [spec(brandInput), spec(modelInput), spec(featureInput)] };
const page = (item: object) => ({
  type: "object", required: ["items", "page", "pageSize", "hasMore"],
  properties: { items: { type: "array", items: item }, page: { type: "integer" },
    pageSize: { type: "integer" }, hasMore: { type: "boolean" } },
});
const security = [{ authBridge: [], sharedAdminSession: [] }, { authBridge: [], authSession: [] }];
function operation(summary: string, response: object, parameters: object[], options: {
  admin?: boolean; body?: object; mutation?: boolean; created?: boolean; permission?: string;
} = {}) {
  return {
    summary, tags: ["Estoque Automotive"],
    parameters: [...(options.admin ? [path("organizationId")] : []), ...parameters, ...(options.mutation ? [csrf] : [])],
    ...(options.admin ? {
      security,
      ...(options.permission?.includes(" ou ")
        ? { "x-permissions": options.permission.split(" ou ").map((permission) => "automotive." + permission) }
        : { "x-permission": "automotive." + options.permission }),
    } : {}),
    ...(options.body ? { requestBody: { required: true, content: json(options.body) } } : {}),
    responses: { [options.created ? "201" : "200"]: { description: summary, content: json(response) }, ...errors },
  };
}
const read = (permission: string) => ({ admin: true, permission });
const write = (permission: string, body?: object, created = false) => ({ admin: true, mutation: true, body, created, permission });
const kind = path("kind", spec(catalogKind));
const vehicleId = path("id");
const actions = {
  publish: ["Publicar veículo", "publish", action],
  hide: ["Ocultar veículo", "publish", action],
  archive: ["Arquivar veículo", "archive", action],
  status: ["Alterar situação comercial", "status.manage", statusAction],
  "correct-status": ["Corrigir situação comercial", "status.correct", correction],
} as const;

const gallery = {
  type: "object", required: ["revision", "items"],
  properties: {
    revision: { type: "integer" },
    items: { type: "array", maxItems: 20, items: { type: "object", properties: {
      id, order: { type: "integer" }, alt: { type: "string" }, cover: { type: "boolean" },
      createdAt: { type: "string", format: "date-time" }, updatedAt: { type: "string", format: "date-time" },
    } } },
  },
};
const photoParameters = [vehicleId, path("photo"), path("variant", spec(variantName))];
const image = { description: "Variante WebP", content: { "image/webp": { schema: { type: "string", format: "binary" } } } };
function imageOperation(parameters: object[], isAdmin = false) {
  const result = operation("Consultar variante da foto", {}, parameters, isAdmin ? read("vehicles.read") : {});
  return { ...result, responses: { ...result.responses, "200": image } };
}
const uploadPhoto = operation("Enviar uma foto", gallery, [
  vehicleId,
  { name: "revision", in: "query", required: true, schema: { type: "integer", minimum: 1 } },
  { name: "alt", in: "query", schema: { type: "string", minLength: 1, maxLength: 240 } },
], write("vehicles.update", undefined, true));
const contactSettings = { type: "object", properties: {
  commercialName: { type: "string" }, whatsappNumber: { type: "string" }, telephone: nullableText, email: nullableText,
  address: nullableText, businessHours: { type: "string" }, instagramProfile: nullableText, interestEnabled: { type: "boolean" },
} };
const adminSettings = { ...contactSettings, properties: { ...contactSettings.properties, whatsappTemplate: nullableText,
  organizationId: id, revision: { type: "integer" }, updatedAt: { type: "string", format: "date-time" }, updatedBy: id } };
const adminLead = { type: "object", properties: { id, vehicleId: { ...nullableText, format: "uuid" }, vehicleSnapshot: { anyOf: [{ type: "object" }, { type: "null" }] },
  name: { type: "string" }, phone: { type: "string" }, email: nullableText, message: nullableText,
  status: { enum: ["new", "in_progress", "completed", "archived"] }, internalObservations: nullableText, revision: { type: "integer" },
  createdAt: { type: "string", format: "date-time" }, updatedAt: { type: "string", format: "date-time" } } };

const movementSeries = {
  type: "array", items: { type: "object", properties: {
    date: { type: "string", format: "date" }, additions: { type: "integer" }, sales: { type: "integer" },
  } },
};
const recordType=path("type",{enum:["profile","showroom","settings","collection","guide","delivery","deal","task","offer","review","sale","expense","trade"]});
const commercial="/public/automotive/{organizationId}";
const obj={type:"object"};
const recordAccess="vehicles.update ou editorial.manage ou deals.manage ou offers.manage ou trade.manage ou costs.manage ou sales.manage";
export const inventoryOpenApi = {
  [admin+"/records/{type}"]:{
    get:operation("Consultar registros por tipo e permissão. ID seleciona o histórico.",obj,[recordType,...query(z.object({id:z.uuid().optional(),parent:z.uuid().optional(),page:z.number().optional()}))],read(recordAccess+" ou vehicles.read")),
    put:operation("Registrar revisão conforme as permissões do tipo e da operação",obj,[recordType],write(recordAccess,{type:"object",required:["vehicle","parent","payload","revision","id"],properties:{id,vehicle:{type:["string","null"]},parent:{type:["string","null"]},revision:{type:"integer",minimum:0},payload:obj}}))
  },
  [admin+"/costs/{id}"]:{get:operation("Custos registrados do veículo",obj,[vehicleId],read("costs.manage"))},
  [admin+"/offer/{id}"]:{get:operation("Obter acesso temporário à proposta vigente",obj,[vehicleId],read("offers.manage"))},
  [admin+"/profile/{id}"]:{get:operation("Conferir vínculos do interessado",obj,[vehicleId],read("deals.manage"))},
  [admin+"/team"]:{get:operation("Vendedores autorizados",{type:"array",items:obj},[],read("deals.manage"))},
  [admin+"/operations"]:{get:operation("Indicadores de operação",obj,query(z.object({from:z.iso.date(),to:z.iso.date(),category:z.string(),status:z.string()})),read("vehicles.read"))},
  [commercial+"/discovery"]:{get:operation("Coleções disponíveis e opção de avaliação",obj,[path("organizationId")])},
  [commercial+"/reading"]:{get:operation("Entregas autorizadas e guia",obj,[path("organizationId"),...query(z.object({kind:z.enum(["delivery","guide"]),page:z.number(),slug:z.string().optional(),id:z.uuid().optional()}))])},
  [commercial+"/offer/{id}"]:{put:operation("Consultar proposta por link privado",obj,[path("organizationId"),vehicleId],{body:spec(z.object({token:z.string().length(43)}))})},
  "/public/automotive/radar/manage":{post:operation("Gerenciar um interesse autorizado",obj,[],{created:true,body:obj})},
  [admin + "/dashboard"]: {
    get: operation("Estoque atual por publicação e movimentação mensal por intervalo de datas", {
      type: "object", properties: {
        available: { type: "integer" }, reserved: { type: "integer" }, sold: { type: "integer" },
        months: movementSeries, days: movementSeries,
      },
    }, query(dashboardFilters), read("vehicles.read")),
  },
  [admin + "/notifications"]: {
    get: operation("Pendências autorizadas da agência", { type: "array", items: {
      type: "object", required: ["source", "total", "latest"], properties: {
        source: { enum: ["leads", "visits", "radar","tasks"] }, total: { type: "integer", minimum: 1 },
        latest: { type: "string", format: "date-time" },
      },
    } }, [], read("admin.access")),
  },
  "/public/automotive/settings": { get: operation("Consultar dados comerciais públicos", { type: "object", properties: {
    settings: { anyOf: [contactSettings, { type: "null" }] },
  } }, [{ name: "organization", in: "query", required: true, schema: id }]) },
  "/public/automotive/leads": { post: {
    ...operation("Enviar solicitação de contato", { type: "object", properties: { accepted: { type: "boolean" } } }, [], { body: spec(publicLeadInput), created: true }),
    security: [{ authBridge: [] }], description: "Uso interno pelo servidor Automotive. O navegador envia os dados ao endpoint same-origin do site; a organização é injetada pelo servidor." } },
  [admin + "/settings"]: {
    get: operation("Consultar configuração comercial", { anyOf: [adminSettings, { type: "null" }] }, [], read("settings.read")),
    put: operation("Salvar configuração comercial", adminSettings, [], write("settings.manage", spec(settingsInput))),
  },
  [admin + "/leads"]: { get: operation("Listar interessados", { ...page(adminLead), properties: { ...page(adminLead).properties, total: { type: "integer" } } }, query(leadListQuery), read("leads.read")) },
  [admin + "/leads/vehicles"]: { get: operation("Listar veículos referenciados por interessados", { type: "array", items: { type: "object" } }, [], read("leads.read")) },
  [admin + "/leads/{id}"]: {
    get: operation("Consultar interessado", { ...adminLead, properties: { ...adminLead.properties, events: { type: "array", items: { type: "object" } } } }, [vehicleId], read("leads.read")),
    put: operation("Atualizar situação e observações do interessado", adminLead, [vehicleId], write("leads.manage", spec(leadChangeInput))),
  },
  [publicPath]: { get: operation("Listar estoque público", page(publicVehicle), query(publicList)) },
  [publicPath + "/options/brands"]: { get: operation("Listar marcas do estoque público", strings, query(publicOrg)) },
  [publicPath + "/{slug}"]: { get: operation("Consultar veículo público", publicVehicle, [path("slug", spec(slug)), ...query(publicOrg)]) },
  [admin + "/vehicles"]: {
    get: operation("Listar estoque", page(adminVehicle), query(adminList), read("vehicles.read")),
    post: operation("Criar rascunho", adminVehicle, [], write("vehicles.create", spec(draft), true)),
  },
  [admin + "/vehicles/{id}"]: {
    get: operation("Consultar estoque", adminVehicle, [vehicleId], read("vehicles.read")),
    patch: operation("Editar veículo", adminVehicle, [vehicleId], write("vehicles.update", spec(patch))),
  },
  [admin + "/vehicles/{id}/photos"]: {
    get: operation("Listar fotos do veículo", gallery, [vehicleId], read("vehicles.read")),
    patch: operation("Alterar galeria do veículo", gallery, [vehicleId], write("vehicles.update", spec(galleryChange))),
    post: {
      ...uploadPhoto,
      requestBody: { required: true, content: { "multipart/form-data": { schema: {
        type: "object", required: ["photo"], additionalProperties: false,
        properties: { photo: { type: "string", format: "binary", description: "JPEG, PNG ou WebP estático. Limite de 12 MiB." } },
      } } } },
      responses: { ...uploadPhoto.responses, "413": { description: "Foto acima de 12 MiB" } },
    },
  },
  [admin + "/vehicles/{id}/photos/{photo}/{variant}"]: { get: imageOperation(photoParameters, true) },
  [publicPath + "/{id}/photos/{photo}/{variant}"]: { get: imageOperation([...photoParameters, ...query(publicOrg)]) },
  [admin + "/vehicles/{id}/history"]: {
    get: operation("Consultar histórico do veículo", page({
      type: "object", additionalProperties: false, properties: {
        id, actorName: nullableText, event: { type: "string" }, createdAt: { type: "string", format: "date-time" },
        reason: nullableText, previous: { anyOf: [historyState, { type: "null" }] }, current: historyState,
      },
    }), [vehicleId, ...query(z.strictObject(pagination))], read("vehicles.read")),
  },
  [admin + "/vehicles/{id}/social-links"]: {
    get: operation("Listar links sociais do veículo", { type: "object", properties: {
      items: { type: "array", maxItems: 20, items: { type: "object", properties: {
        id, contentType: { enum: ["post", "reel"] }, url: { type: "string", format: "uri" },
        title: nullableText, order: { type: "integer" },
      } } },
    } }, [vehicleId], read("vehicles.read")),
    post: operation("Associar publicação ou Reel", { type: "object", properties: { revision: { type: "integer" }, items: { type: "array" } } }, [vehicleId], write("social_links.manage ou vehicles.update", { type: "object", required: ["revision", "url"], properties: { revision: { type: "integer", minimum: 1 }, url: { type: "string", maxLength: 2048 }, title: { type: ["string", "null"], maxLength: 120 } } }, true)),
  },
  [admin + "/vehicles/{id}/social-links/{linkId}"]: {
    patch: operation("Editar link social", { type: "object", properties: { revision: { type: "integer" }, items: { type: "array" } } }, [vehicleId, path("linkId")], write("social_links.manage ou vehicles.update", { type: "object", required: ["revision"], properties: { revision: { type: "integer", minimum: 1 }, url: { type: "string", maxLength: 2048 }, title: { type: ["string", "null"], maxLength: 120 } } })),
    delete: operation("Remover link social", { type: "object", properties: { revision: { type: "integer" }, items: { type: "array" } } }, [vehicleId, path("linkId")], write("social_links.manage ou vehicles.update", { type: "object", required: ["revision"], properties: { revision: { type: "integer", minimum: 1 } } })),
  },
  [admin + "/vehicles/{id}/social-links/reorder"]: {
    put: operation("Ordenar links sociais", { type: "object", properties: { revision: { type: "integer" }, items: { type: "array" } } }, [vehicleId], write("social_links.manage ou vehicles.update", { type: "object", required: ["revision", "ids"], properties: { revision: { type: "integer", minimum: 1 }, ids: { type: "array", maxItems: 20, items: id } } })),
  },
  ...Object.fromEntries(Object.entries(actions).map(([key, [label, permission, body]]) => [
    admin + "/vehicles/{id}/" + key, { post: operation(label, adminVehicle, [vehicleId], write("vehicles." + permission, spec(body))) },
  ])),
  [admin + "/catalog/categories"]: {
    get: operation("Listar categorias", { type: "array", items: category }, [], read("catalog.read")),
  },
  [admin + "/catalog/{kind}"]: {
    get: operation("Listar catálogo", page(catalogEntry), [kind, ...query(catalogList)], read("catalog.read")),
    post: operation("Criar entrada do catálogo", catalogEntry, [kind], write("catalog.manage", catalogInput, true)),
  },
  [admin + "/catalog/{kind}/{id}"]: {
    put: operation("Editar entrada do catálogo", catalogEntry, [kind, vehicleId], write("catalog.manage", catalogInput)),
  },
  [admin + "/catalog/{kind}/{id}/deactivate"]: {
    post: operation("Desativar entrada do catálogo", catalogEntry, [kind, vehicleId], write("catalog.manage")),
  },
  [admin + "/catalog/starter"]: {
    post: operation("Importar catálogo inicial", { type: "object", properties: { modelsCreated: { type: "integer" } } },
      [], write("catalog.manage")),
  },
};
