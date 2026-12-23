const admin = '/admin/martial-arts/{organizationId}/store';
const publicStore = '/public/martial-arts/store';
const uuid = { type: 'string', format: 'uuid' };
const errorSchema = { type: 'object', required: ['erro'], properties: { erro: { type: 'string' } } };
const secured = [{ authBridge: [], sharedAdminSession: [] }];
const csrf = { name: 'x-csrf-token', in: 'header', required: true, schema: { type: 'string' } };
const organization = { name: 'organizationId', in: 'path', required: true, schema: uuid };
const json = (schema: object) => ({ 'application/json': { schema } });
const errors = {
  400: { description: 'Dados inválidos', content: json(errorSchema) },
  401: { description: 'Sessão inválida', content: json(errorSchema) },
  403: { description: 'Organização ou permissão rejeitada', content: json(errorSchema) },
  404: { description: 'Registro indisponível', content: json(errorSchema) },
  409: { description: 'Conflito de revisão, estado ou estoque', content: json(errorSchema) },
  503: { description: 'Banco ou serviço indisponível', content: json(errorSchema) },
};
const genericBody = {
  required: true,
  content: json({ type: 'object', description: 'Consulte a validação do contrato no endpoint e no guia operacional da loja.' }),
};

function operation(summary: string, permission?: string | string[], options: {
  mutation?: boolean; body?: boolean; created?: boolean; public?: boolean; response?: string;
  parameters?: object[]; tag?: string;
} = {}) {
  const permissions = permission ? Array.isArray(permission) ? permission : [permission] : [];
  const secureAdmin = !options.public && permissions.length > 0;
  const responseCode = options.created ? '201' : '200';
  return {
    summary,
    tags: [options.tag ?? 'Loja Martial Arts'],
    ...(secureAdmin ? { security: secured, 'x-permissions': permissions } : options.public && options.mutation ? { security: [{ authBridge: [] }] } : {}),
    parameters: [
      ...(!options.public ? [organization] : []),
      ...(options.mutation ? [...(!options.public ? [csrf] : [])] : []),
      ...(options.parameters ?? []),
    ],
    ...(options.body ? { requestBody: genericBody } : {}),
    responses: {
      [responseCode]: { description: options.response ?? 'Operação concluída' },
      ...errors,
    },
  };
}

const id = (name: string) => ({ name, in: 'path', required: true, schema: uuid });
const page = { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 10000, default: 1 } };
const search = { name: 'search', in: 'query', schema: { type: 'string', maxLength: 160, default: '' } };
const publicOrganization = { name: 'organization', in: 'query', required: true, schema: uuid };
const period = [
  { name: 'from', in: 'query', required: true, schema: { type: 'string', format: 'date' } },
  { name: 'to', in: 'query', required: true, schema: { type: 'string', format: 'date' } },
];

export const storeOpenApi = {
  [`${admin}/disciplines`]: {
    get: operation('Listar modalidades disponíveis para relacionar produtos', 'martial_arts.store.products.read'),
  },
  [`${admin}/settings`]: {
    get: operation('Consultar configuração da vitrine', 'martial_arts.store.settings.manage'),
    put: operation('Habilitar ou desabilitar a vitrine pública', 'martial_arts.store.settings.manage', { mutation: true, body: true }),
  },
  [`${admin}/categories`]: {
    get: operation('Listar categorias da loja', 'martial_arts.store.products.read'),
    post: operation('Criar categoria', 'martial_arts.store.categories.manage', { mutation: true, body: true, created: true }),
  },
  [`${admin}/categories/{id}`]: {
    put: operation('Editar ou desativar categoria', 'martial_arts.store.categories.manage', { mutation: true, body: true }),
  },
  [`${admin}/products`]: {
    get: operation('Listar produtos', 'martial_arts.store.products.read', { parameters: [page, search] }),
    post: operation('Criar produto simples ou com variações', 'martial_arts.store.products.manage', { mutation: true, body: true, created: true }),
  },
  [`${admin}/products/{id}`]: {
    put: operation('Editar produto e modalidades relacionadas', 'martial_arts.store.products.manage', { mutation: true, body: true }),
  },
  [`${admin}/products/{productId}/visibility`]: {
    put: operation('Publicar, ocultar, ativar ou desativar produto', 'martial_arts.store.products.manage', { mutation: true, body: true }),
  },
  [`${admin}/products/{productId}/sellables`]: {
    get: operation('Listar SKUs e variações', 'martial_arts.store.products.read', { parameters: [id('productId')] }),
    post: operation('Adicionar variação', 'martial_arts.store.products.manage', { mutation: true, body: true, created: true, parameters: [id('productId')] }),
  },
  [`${admin}/products/{productId}/sellables/{id}`]: {
    put: operation('Editar variação', 'martial_arts.store.products.manage', { mutation: true, body: true, parameters: [id('productId'), id('id')] }),
  },
  [`${admin}/products/{id}/costs`]: {
    get: operation('Consultar custos de aquisição (restrito)', 'martial_arts.store.reports.cost', { parameters: [id('id')] }),
    put: operation('Corrigir custo de aquisição', ['martial_arts.store.reports.cost', 'martial_arts.store.products.manage'], { mutation: true, body: true, parameters: [id('id')] }),
  },
  [`${admin}/inventory`]: {
    get: operation('Consultar estoque disponível, reservado e físico', 'martial_arts.store.inventory.read', { parameters: [page, search] }),
  },
  [`${admin}/inventory/summary`]: {
    get: operation('Consultar resumo, itens baixos e movimentações recentes', 'martial_arts.store.inventory.read'),
  },
  [`${admin}/inventory/{sellableId}/movements`]: {
    get: operation('Consultar histórico de movimentações', 'martial_arts.store.inventory.read', { parameters: [id('sellableId'), page] }),
  },
  [`${admin}/inventory/{sellableId}/adjustments`]: {
    post: operation('Registrar entrada ou ajuste justificado', 'martial_arts.store.inventory.manage', { mutation: true, body: true, parameters: [id('sellableId')] }),
  },
  [`${admin}/orders`]: {
    get: operation('Listar e filtrar solicitações de retirada', 'martial_arts.store.orders.read', { parameters: [page, search, { name: 'status', in: 'query', schema: { type: 'string', enum: ['new', 'in_progress', 'confirmed', 'awaiting_payment', 'ready', 'completed', 'cancelled'] } }] }),
  },
  [`${admin}/orders/summary`]: {
    get: operation('Consultar contagem de pedidos por situação', 'martial_arts.store.orders.read'),
  },
  [`${admin}/orders/{id}`]: {
    get: operation('Consultar detalhes de pedido', 'martial_arts.store.orders.read', { parameters: [id('id')] }),
    put: operation('Editar observações ou situação do pedido', 'martial_arts.store.orders.manage', { mutation: true, body: true, parameters: [id('id')] }),
  },
  [`${admin}/orders/{id}/reservation`]: {
    post: operation('Confirmar, cancelar ou liberar reserva vencida', 'martial_arts.store.orders.manage', { mutation: true, body: true, parameters: [id('id')] }),
  },
  [`${admin}/orders/{id}/complete`]: {
    post: operation('Registrar venda e pagamento do pedido. Com awaitPickup, aguardar a retirada', ['martial_arts.store.orders.manage', 'martial_arts.store.sales.manage', 'martial_arts.store.payments.record'], { mutation: true, created:true, body: true, parameters: [id('id')] }),
  },
  [`${admin}/orders/{id}/pickup`]: {
    post: operation('Confirmar retirada presencial do pedido pago', 'martial_arts.store.orders.manage', { mutation:true, created:true, body:true, parameters:[id('id')] }),
  },
  [`${admin}/sales`]: {
    get: operation('Listar vendas da loja', 'martial_arts.store.sales.read', { parameters: [page] }),
    post: operation('Registrar venda presencial e pagamento manual', ['martial_arts.store.sales.manage', 'martial_arts.store.payments.record'], { mutation: true, body: true, created: true }),
  },
  [`${admin}/sales/summary`]: {
    get: operation('Consultar vendas e valores recebidos ou pendentes', 'martial_arts.store.sales.read'),
  },
  [`${admin}/sales/margin`]: {
    get: operation('Consultar margem estimada a partir dos custos registrados', ['martial_arts.store.sales.read', 'martial_arts.store.reports.cost'], { parameters: period }),
  },
  [`${admin}/sales/best-sellers`]: {
    get: operation('Consultar produtos mais vendidos no período', 'martial_arts.store.sales.read', { parameters: [...period, { name: 'category', in: 'query', schema: uuid }] }),
  },
  [`${admin}/sales/{id}`]: {
    get: operation('Consultar comprovante e snapshots históricos da venda', 'martial_arts.store.sales.read', { parameters: [id('id')] }),
  },
  [`${admin}/sales/{id}/reversal`]: {
    post: operation('Estornar venda com justificativa e auditoria financeira', 'martial_arts.store.financial.correct', { mutation: true, body: true, parameters: [id('id')] }),
  },
  ['/admin/martial-arts/{organizationId}/payments/{id}/reverse']: {
    put: operation('Estornar pagamento; compra da loja exige permissão financeira específica', ['martial_arts.payments.manage', 'martial_arts.store.financial.correct'], { mutation: true, body: true, parameters: [id('id')], tag: 'Financeiro Martial Arts' }),
  },
  [`${admin}/products/{productId}/photos`]: {
    get: operation('Listar fotografias do produto', 'martial_arts.store.products.read', { parameters: [id('productId')] }),
    post: operation('Enviar fotografia com remoção de metadados', 'martial_arts.store.products.manage', { mutation: true, body: true, created: true, parameters: [id('productId')] }),
  },
  [`${admin}/products/{productId}/photos/{id}`]: {
    patch: operation('Ordenar, selecionar capa ou ocultar fotografia', 'martial_arts.store.products.manage', { mutation: true, body: true, parameters: [id('productId'), id('id')] }),
  },
  [`${admin}/photos/{id}/{variant}`]: {
    get: operation('Obter imagem administrativa protegida', 'martial_arts.store.products.read', { parameters: [id('id'), { name: 'variant', in: 'path', required: true, schema: { type: 'string', enum: ['main', 'medium', 'thumb'] } }] }),
  },
  [`${publicStore}/disciplines`]: {
    get: operation('Listar modalidades com produtos publicados', undefined, { public: true, parameters: [publicOrganization] }),
  },
  [`${publicStore}/categories`]: {
    get: operation('Listar categorias com produtos publicados', undefined, { public: true, parameters: [publicOrganization] }),
  },
  [`${publicStore}/products`]: {
    get: operation('Buscar produtos publicados, por categoria e modalidade', undefined, { public: true, parameters: [publicOrganization, page, search,
      { name: 'category', in: 'query', schema: uuid }, { name: 'discipline', in: 'query', schema: uuid }] }),
  },
  [`${publicStore}/products/{slug}`]: {
    get: operation('Consultar produto publicado e disponibilidade', undefined, { public: true, parameters: [publicOrganization, { name: 'slug', in: 'path', required: true, schema: { type: 'string' } }] }),
  },
  [`${publicStore}/photos/{id}/{variant}`]: {
    get: operation('Obter fotografia apenas enquanto o produto estiver publicado', undefined, { public: true, parameters: [publicOrganization, id('id'), { name: 'variant', in: 'path', required: true, schema: { type: 'string', enum: ['main', 'medium', 'thumb'] } }] }),
  },
  [`${publicStore}/orders`]: {
    post: operation('Enviar solicitação de retirada sem conta de aluno nem pagamento online', undefined, { public: true, mutation: true, body: true, created: true }),
  },
};
