import {ruleInput,feedbackInput as journeyFeedback} from "./progression/journey-management.js";
import {policyInput} from "./attendance/windows.js";
import {receiptInput} from "./certificates/contracts.js";
import {closureInput} from "./attendance/contracts.js";
import {challengeInput} from "./achievements/contracts.js";
import {experienceInput} from "./portal/announcements.service.js";
import {editorialInput} from "./content/contracts.js";
import {feedbackInput,studentInput} from "./training-library/community.js";
import {command,assessment,clearance} from "./training-library/curriculum-contracts.js";
import { z } from 'zod';
import { createStudentInput,portraitInput } from './students/contracts.js';
import { cardVerification, recoveryRequest, portalRecovery } from './portal/contracts.js';
import { batchInput,expenseInput,chargeCorrectionInput, planInput, planLifecycleInput } from './finance/contracts.js';
import { batchPromotionInput } from './progression/contracts.js';
import { submissionInput, templateInput } from './assessments/contracts.js';

import { eventInput } from './events/contracts.js';

const root = '/admin/martial-arts/{organizationId}';
const uuid = { type: 'string', format: 'uuid' };
const path = (name: string) => ({ name, in: 'path', required: true, schema: uuid });
const query = (name: string, schema: object = { type: 'string' }) => ({ name, in: 'query', schema });
const csrf = { name: 'x-csrf-token', in: 'header', required: true, schema: { type: 'string' } };
const json = (schema: object) => ({ 'application/json': { schema } });
const response = { description: 'Operação concluída' };

function operation(summary: string, permissions: string[], options: {
  ids?: string[]; query?: object[]; mutation?: boolean; body?: object; created?: boolean;
} = {}) {
  return {
    summary, 'x-permissions': permissions.map(permission => 'martial_arts.' + permission),
    security: [{ authBridge: [], sharedAdminSession: [] }],
    parameters: [path('organizationId'), ...(options.ids ?? []).map(path), ...(options.query ?? []), ...(options.mutation ? [csrf] : [])],
    ...(options.body ? { requestBody: { required: true, content: json(options.body) } } : {}),
    responses: {
      [options.created ? 201 : 200]: response,
      400: { description: 'Dados inválidos' }, 401: { description: 'Sessão inválida' },
      403: { description: 'Permissão ou organização rejeitada' }, 404: { description: 'Registro indisponível' },
      409: { description: 'Conflito de revisão ou estado' },
    },
  };
}
const input = (schema: z.ZodType) => z.toJSONSchema(schema, { io: 'input' });
const publicBody = {
  organizationId: uuid, token: { type: 'string', pattern: '^[A-Za-z0-9_-]{43}$' },
};
function publicRequest(summary: string, schema: object, status: number) {
  return {
    summary, security: [{ authBridge: [] }],
    requestBody: { required: true, content: json(schema) },
    responses: { [status]: response, 400: { description: 'Dados inválidos' },
      403: { description: 'Origem rejeitada' }, 404: { description: 'Link indisponível' } },
  };
}
const assessmentRoute = root + '/inquiries/{inquiry}/assessments';
const assessmentIds = ['inquiry', 'id'];

function curriculumOperation(summary: string, permissions: string[], body?: object, ids?: string[]) {
  return {
    ...operation(summary, permissions, { ids, body, mutation: !!body, created: !!body }),
    'x-any-permissions': ['martial_arts.content.manage', 'martial_arts.training.assigned.manage'],
  };
}
const portalStudent = [path('studentId'), { name: 'martial_portal_session', in: 'cookie', required: true,
  description: 'Sessão do portal com vínculo acadêmico. Prefixo __Host- sob HTTPS.', schema: { type: 'string' } }];

function personalAction(summary:string,body:z.ZodType,material=false){
  return {post:{summary,security:[{authBridge:[]}],parameters:[...portalStudent,...(material?[path("material")]:[]),csrf],
    requestBody:{required:true,content:json(input(body))},responses:{201:response,400:{description:"Entrada inválida"},403:{description:"Acesso negado"},409:{description:"Operação indisponível"}}}};
}

export const schoolManagementOpenApi = {
  [root+'/attendance-policy']:{
    get:operation('Consultar a configuração da chamada automática',['attendance.manage']),
    put:operation('Configurar as próximas chamadas',['attendance.manage','classes.manage'],{mutation:true,body:input(policyInput)})
  },
  [root+'/certificates/receipts']:{
    get:operation('Consultar participação e recebimento de certificado',['certificates.read'],{
      query:[query('studentId',uuid),query('term'),query('page',{type:'integer',minimum:1})]}),
    post:operation('Registrar recebimento ou correção. Exames também exigem exams.read',['certificates.read','certificates.manage'],
      {mutation:true,created:true,body:input(receiptInput)})
  },
  '/portal/dependents/{studentId}/check-in':{
    get:{summary:'Aulas abertas ao próprio aluno',security:[{authBridge:[]}],parameters:portalStudent,
      responses:{200:response,401:{description:'Sessão inválida'},403:{description:'Acesso negado'}}}
  },
  '/portal/dependents/{studentId}/check-in/confirm':personalAction('Confirmar presença do próprio aluno',z.strictObject({sessionId:z.uuid()})),
  [root+'/certificates/{id}/progression']:{
    get:operation('Graduações relacionadas ao certificado',['certificates.read','certificates.manage','graduation.manage'],{ids:['id']}),
    put:operation('Vincular ou desvincular certificado de uma graduação',['certificates.read','certificates.manage','graduation.manage'],{ids:['id'],mutation:true,body:input(z.strictObject({revision:z.number().int().nonnegative(),progression:z.uuid().nullable()}))})
  },
  [root+'/sessions/closure']:{post:operation('Feriado ou recesso da turma',['classes.manage'],{mutation:true,created:true,body:input(closureInput)})},
  [root+'/inquiries/{id}/workflow']:{post:operation('Assumir atendimento ou registrar retorno',['inquiries.manage'],{ids:['id'],mutation:true,created:true,body:input(z.strictObject({action:z.enum(['assigned','follow_up'])}))})},
  [root+'/portal-access/announcements/{id}/contact']:{post:operation('Solicitar conversa manual com adulto',['portal.manage','students.read'],{ids:['id'],mutation:true,created:true,body:input(z.strictObject({revision:z.number().int().positive()}))})},
  [root+'/inquiries/{id}/manual-contact']:{post:operation('Registrar abertura manual de WhatsApp',['inquiries.manage'],{ids:['id'],mutation:true,created:true})},
  [root+'/birthdays']:{get:operation('Aniversários de adultos em 30 dias',['students.read','classes.read'])},
  [root+'/achievements/challenges']:{
    get:operation('Progresso coletivo',['graduation.manage']),
    post:operation('Abrir ou arquivar desafio',['graduation.manage'],{mutation:true,created:true,body:input(challengeInput)})},
  [root+'/portal-access/feedback']:{
    get:operation('Respostas e satisfação agregada',['portal.manage']),
    post:operation('Registrar revisão de resposta',['portal.manage'],{mutation:true,created:true,body:input(z.object({id:z.uuid()}))})},
  [root+'/editorial']:{
    get:operation('Versões editoriais e planos com plans.read',['settings.manage'],{query:[query("plans")]}),
    put:operation('Revisar publicação. Oferta requer plans.manage',['settings.manage'],{mutation:true,body:input(editorialInput)})},
  [root+'/cash-summary']:{get:operation('Resultado de caixa por período',['reports.read','payments.read'],{query:["from","to"].map(name=>({...query(name,{type:"string",format:"date"}),required:true}))})},
  [root+'/expenses']:{post:operation('Lançar ou corrigir despesa',['payments.manage','reports.read'],{mutation:true,created:true,body:input(expenseInput)})},
  [root+'/payment-batches']:{post:operation('Recebimento em lote. Responsável exige guardians.read',['payments.manage','charges.read'],{mutation:true,created:true,body:input(batchInput)})},
  [root+'/training-library/search']:{get:{...curriculumOperation('Busca de títulos autorizados',[]),parameters:[path('organizationId'),{...query('term',{type:'string',minLength:2,maxLength:80}),required:true}]}},
  [root+'/training-library/materials/{id}/discussion']:{
    get:curriculumOperation('Consultar dúvidas privadas',[],undefined,['id']),
    post:curriculumOperation('Configurar leitura e responder dúvidas',[],input(feedbackInput),['id'])},
  '/portal/study/{studentId}/{material}':personalAction('Consultar, perguntar ou confirmar leitura',studentInput,true),
  '/portal/study/{studentId}':personalAction('Lista pessoal de estudos',z.object({kind:z.enum(["material","routine"]),id:z.uuid(),action:z.enum(["visit","save","remove"])})),
  '/portal/referrals/{studentId}':personalAction('Indicação pessoal',z.object({action:z.enum(["get","create","revoke"])})),
  '/portal/experience/{studentId}':personalAction('Satisfação e sugestões',experienceInput),
  [root + '/levels/{level}/requirements']:{
    get:operation('Versões dos requisitos de graduação',['graduation.manage'],{ids:['level']}),
    post:operation('Configurar requisitos de graduação',['graduation.manage'],{ids:['level'],body:input(ruleInput),mutation:true,created:true}),
  },
  [root+'/students/{id}/journey']:{
    get:curriculumOperation('Jornada no escopo docente',['students.read','graduation.manage'],undefined,['id']),
    post:curriculumOperation('Registrar feedback opcional',['students.read','graduation.manage'],input(journeyFeedback),['id']),
  },
  [root+'/curricula/assessment/attention']:{
    get:curriculumOperation('Indicadores objetivos do monitor',['exams.read','graduation.manage']),
  },
  [root + '/curricula']: {
    get: curriculumOperation('Currículos e referências no escopo do professor', []),
    post: curriculumOperation('Salvar, versionar e gerenciar publicação', [], input(command)),
  },
  [root + '/curricula/assessment']: {
    get: curriculumOperation('Acompanhamento curricular', ['graduation.manage']),
    post: curriculumOperation('Registrar resultado individual e feedback', ['graduation.manage'], input(assessment)),
  },
  [root+'/curricula/assessment/teaching']:{get:curriculumOperation('Resumo docente no escopo de treinamento',['graduation.manage'])},
  [root + '/curricula/assessment/history/{id}']: {
    get: curriculumOperation('Histórico técnico da versão', ['graduation.manage'], undefined, ['id']),
  },
  [root + '/curricula/assessment/study/{id}']: {
    get: curriculumOperation('Consulta de materiais por matrícula', ['graduation.manage'], undefined, ['id']),
  },
  [root + '/curricula/assessment/preparation']: {
    get: curriculumOperation('Preparação para exame', ['graduation.manage','exams.read']),
  },
  [root + '/curricula/assessment/clearance']: {
    post: curriculumOperation('Registrar decisão do professor', ['graduation.manage','exams.manage'], input(clearance)),
  },
  '/portal/curricula/{studentId}': {
    get: {summary:'Trilhas autorizadas e indicadores técnicos',security:[{authBridge:[]}],parameters:portalStudent,responses:{200:response}},
  },
  '/portal/curricula/{studentId}/{plan}/{item}': {
    post: {summary:'Registrar consulta pelo próprio aluno',security:[{authBridge:[]}],
      parameters:[...portalStudent,path('plan'),path('item'),csrf],responses:{201:response}},
  },
  '/public/martial-arts/{organizationId}/events': {
    get: { summary: 'Eventos autorizados no site da escola', security: [], parameters: [path('organizationId')],
      description: 'items inclui eventos publicados e concluídos. discipline nula indica ambas as modalidades. status é upcoming, ongoing ou past.',
      responses: { 200: response, 400: { description: 'Organização inválida' } } },
  },
  [root + '/events']: {
    get: operation('Eventos da escola', ['events.read']),
    post: operation('Cadastrar evento', ['events.manage'], { mutation: true, created: true, body: input(eventInput) }),
  },
  [root + '/events/{id}']: {
    put: operation('Editar evento', ['events.manage'], { ids: ['id'], mutation: true, body: input(eventInput) }),
  },
  [root + '/dashboard']: {
    get: { ...operation('Indicadores de operação da escola', ['dashboard.read'], { query: [query('from'),query('to'),query('enrollmentStatus')] }),
      description: 'Inclui matrículas ativas por modalidade (disciplines) e marcações diárias do período escolhido ou dos últimos sete dias (days), com presenças e atrasos em attended.' },
  },
  [root + '/financial-report']: {
    get: operation('Saldos e recebimentos por data e tipo de cobrança',['reports.read'], {
      query: [
        ...['from','to','asOf'].map(name => ({ ...query(name,{ type:'string',format:'date' }), required:true })),
        query('kind',{ type:'string',enum:['recurring','enrollment','exam','store','other'] }),
      ],
    }),
  },
  [root + '/dashboard/notifications']: {
    get: {
      ...operation('Pendências autorizadas da escola', []),
      description: 'Retorna apenas as categorias permitidas para o administrador da organização ativa.',
      responses: {
        200: { description: 'Pendências por categoria', content: json({ type: 'array', items: {
          type: 'object', required: ['source', 'total', 'latest'], properties: {
            source: { enum: ['registrations', 'inquiries', 'contracts', 'orders', 'events'] },
            total: { type: 'integer', minimum: 1 }, latest: { type: 'string', format: 'date-time' },
          },
        } }) },
        401: { description: 'Sessão inválida' }, 403: { description: 'Organização rejeitada' },
      },
    },
  },
  [root + '/students']: {
    post: {
      ...operation('Cadastrar aluno e vincular responsável opcional', ['students.manage'], {
        mutation: true, created: true, body: input(createStudentInput),
      }),
      description: 'O cadastro é atômico. Responsável ou contato de emergência exige guardians.read e guardians.manage. Observações exigem students.sensitive.read e students.sensitive.manage.',
    },
  },
  [root + '/charges']: {
    get: operation('Listar cobranças', ['charges.read'], { query: [
      query('page', { type: 'integer', minimum: 1, maximum: 10000 }), query('studentId', uuid), query('search'),
      query('status', { type: 'string', enum: ['all', 'open', 'paid', 'cancelled'] }),
      query('kind', { type: 'string', enum: ['recurring', 'enrollment', 'exam', 'other', 'store'] }),
      query('period', { type: 'string', format: 'date' }), query('dueDate', { type: 'string', format: 'date' }),
      query('overdue', { type: 'string', enum: ['yes', 'no'] }),
    ] }),
  },
  [root + '/charges/{id}']: {
    put: operation('Corrigir cobrança elegível', ['charges.manage'], { ids: ['id'], mutation: true, body: input(chargeCorrectionInput) }),
  },
  [root + '/plans/{id}']: {
    put: operation('Editar ou alterar situação de plano', ['plans.manage'], {
      ids: ['id'], mutation: true, body: input(z.union([planInput, planLifecycleInput])),
    }),
  },
  [root + '/progressions']: {
    get: operation('Consultar alunos matriculados e graduações', ['graduation.read'], { query: [
      query('page', { type: 'integer', minimum: 1, maximum: 10000 }), query('search'), query('discipline', uuid),
      query('className'), query('level', uuid), query('graduation'), query('studentStatus'), query('tenure'),
    ] }),
  },
  [root + '/exams/{id}/promotions']: {
    post: operation('Registrar graduações aprovadas em lote', ['graduation.manage', 'exams.read'],
      { ids: ['id'], mutation: true, created: true, body: input(batchPromotionInput) }),
  },
  [root + '/assessment-template']: {
    get: operation('Consultar modelo de avaliação', ['assessments.configure', 'assessments.manage']),
    put: operation('Salvar nova versão da avaliação', ['assessments.configure'], { mutation: true, body: input(templateInput) }),
  },
  [root + '/assessment-collection']: {
    put: operation('Configurar coleta de avaliação', ['assessments.configure'], { mutation: true, body: {
      type: 'object', required: ['revision', 'enabled', 'policyApproved'],
      properties: { revision: { type: 'integer' }, enabled: { type: 'boolean' }, policyApproved: { type: 'boolean' } },
    } }),
  },
  [assessmentRoute]: {
    get: operation('Listar estados das avaliações da aula', ['assessments.manage', 'assessments.review'], { ids: ['inquiry'] }),
    post: operation('Gerar link individual', ['assessments.manage'], { ids: ['inquiry'], mutation: true, created: true }),
  },
  [assessmentRoute + '/manual']: {
    post: operation('Registrar avaliação presencial', ['assessments.manage'],
      { ids: ['inquiry'], mutation: true, created: true, body: input(submissionInput) }),
  },
  [assessmentRoute + '/{id}']: {
    get: operation('Consultar respostas para revisão', ['assessments.review'], { ids: assessmentIds }),
    put: operation('Registrar revisão e precauções', ['assessments.review'], { ids: assessmentIds, mutation: true, body: {
      type: 'object', required: ['precautions', 'needsInstructorReview'],
      properties: { precautions: { type: 'string', maxLength: 4000 }, needsInstructorReview: { type: 'boolean' } },
    } }),
  },
  [assessmentRoute + '/{id}/revoke']: {
    put: operation('Revogar link da avaliação', ['assessments.manage'], { ids: assessmentIds, mutation: true }),
  },
  [root + '/students/{id}/portrait']: {
    get: operation('Consultar estado da fotografia privada', ['students.read','students.sensitive.read'], { ids: ['id'] }),
    put: operation('Autorizar, remover ou revogar fotografia', ['students.read','students.sensitive.read','students.sensitive.manage','guardians.read'], { ids: ['id'],mutation:true,body:input(portraitInput) }),
  },
  [root + '/students/{id}/assessment-precautions']: {
    get: operation('Ler precauções de aluno atribuído', ['assessments.assigned.read'], { ids: ['id'] }),
  },
  [root + '/inquiries/{id}/assessment-precautions']: {
    get: operation('Ler precauções de aula atribuída', ['assessments.assigned.read'], { ids: ['id'] }),
  },
  [root + '/assessments/erase-expired']: {
    post: operation('Eliminar respostas e precauções expiradas', ['assessments.erase'], { mutation: true, created: true }),
  },
  '/portal/auth/recovery/request': {
    post: { ...publicRequest('Solicitar recuperação com o desafio de login', input(recoveryRequest), 202), parameters: [csrf] },
  },
  '/portal/auth/recovery/complete': {
    post: publicRequest('Redefinir a senha com link de uso único', input(portalRecovery), 201),
  },
  '/public/martial-arts/cards/verify': {
    post: {
      summary: 'Validar código da carteirinha sem exibir o nome completo',
      security: [{ authBridge: [] }],
      requestBody: { required: true, content: json(input(cardVerification)) },
      responses: {
        200: {
          description: 'Somente um cadastro ativo retorna o primeiro nome com os demais nomes ocultos.',
          content: json({ oneOf: [
            { type: 'object', additionalProperties: false, required: ['valid'], properties: { valid: { type: 'boolean', enum: [false] } } },
            { type: 'object', additionalProperties: false, required: ['valid', 'maskedName'],
              properties: { valid: { type: 'boolean', enum: [true] }, maskedName: { type: 'string' } } },
          ] }),
        },
        400: { description: 'Código inválido' },
        403: { description: 'Origem rejeitada' },
        429: { description: 'Limite de consultas excedido' },
      },
    },
  },
  '/public/martial-arts/assessment/form': {
    post: publicRequest('Abrir formulário vinculado ao token', {
      type: 'object', required: ['organizationId', 'token'], properties: publicBody,
    }, 200),
  },
  '/public/martial-arts/assessment/submit': {
    post: publicRequest('Enviar avaliação individual', input(z.strictObject({
      organizationId: z.uuid(), token: z.string().regex(/^[A-Za-z0-9_-]{43}$/), ...submissionInput.shape,
    })), 201),
  },
};
