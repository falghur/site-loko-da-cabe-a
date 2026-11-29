# Plano de migração incremental

A sequência e os gates por GOAL estão em [ROADMAP.md](../roadmap/ROADMAP.md). Este plano usa os caminhos reais do worktree de 2026-11-26. As mudanças abaixo dependem dos GOALs correspondentes.

## Fundação executada no GOAL 01

`apps/automotive-web` contém a aplicação Astro, incluindo SSR administrativo, scripts, migrations e assets. `apps/martial-arts-web`, `apps/admin` e `apps/api` são fundações executáveis. pnpm e Turbo orquestram os quatro apps, sem pacotes compartilhados antecipados. Compose local usa uma imagem compartilhada, PostgreSQL legado persistente e instância de teste descartável. A separação lógica foi implementada no GOAL 02. O corte de autenticação continua numa etapa seguinte. Consulte o [status](../PROJECT_STATUS.md) para a evidência atual.

## Base de dados executada no GOAL 02

Provisionamento local explícito mantém o volume e os objetos do Automotive legado em `public`. Os schemas gerenciados são `platform` e `platform_migrations`, com papéis independentes. O proprietário existente do banco Automotive é preservado quando é o administrador de bootstrap. Os novos bancos usam papéis proprietários NOLOGIN. Nenhuma conta ou sessão foi importada. Backups e ensaios de restauração seguem o [guia operacional](DATABASE_OPERATIONS.md).

## Autenticação central no GOAL 03

O schema 002 do core, a API NestJS, a CLI e o importador implementam a transição local. O modo core exige host dedicado e associação explícita da organização Automotive. Sessões legadas requerem novo login. Use o [procedimento de ensaio, corte e rollback](AUTHENTICATION.md).

## Mapa de arquivos

| Fonte | Decisão | Destino e condição |
| --- | --- | --- |
| `index.html`, `css/`, `js/`, `assets/` | KEEP, candidato a DEPRECATE | Manter no lugar até equivalência, revisão de referências e autorização específica. Candidato futuro por duplicar o ponto de entrada público Astro. |
| `src/pages/index.astro`, `veiculos/index.astro`, `src/layouts/`, `src/components/`, `src/styles/`, `src/scripts/site.ts` | MOVE | `apps/automotive-web/src/`, inicialmente sem mudar HTML, aparência, hidratação, URLs ou comportamento. |
| `public/images/`, `docs/screenshots/`, `docs/ASSET_SOURCES.md`, `docs/DESIGN_SYSTEM.md` | MOVE + KEEP | Imagens para `apps/automotive-web/public/images/` com URLs preservadas; referências visuais e licenças em docs. |
| `src/styles/global.css`, componentes de formulário e card | ADAPT | Mapear propriedades para `packages/design-tokens` antes de aplicar Tailwind. Manter CSS existente durante a paridade. Extrair primitivas para `packages/ui` quando houver uso real; conservar composição editorial no produto. |
| `src/data/`, `src/types/`, `src/utils/`, `src/repositories/vehicle-repository.ts` | MOVE, depois ADAPT | Dados de demonstração e benefícios em Automotive. Contratos públicos de veículo em `packages/contracts`; repositório passa a consultar `packages/api-client` quando a API real estiver pronta. Fixtures permanecem isoladas, com preços inteiros em centavos e estados verificados. |
| `src/pages/admin/`, `src/scripts/admin-login.ts` | ADAPT | Admin SPA em `apps/admin`, preservando visual, navegação direta, feedback e acessibilidade. Manter formulário SSR funcional durante a transição e decidir compatibilidade sem JS antes do corte. |
| `src/pages/api/admin/`, `src/middleware.ts`, `src/lib/admin-*.ts`, `src/lib/{environment,security,password-hash}.ts`, `src/env.d.ts` | ADAPT, REPLACE adaptadores | Services, controllers e guards Nest no core. Reutilizar formatos e semântica de segurança; substituir integração e Locals do Astro por contexto/guards de API para tornar efetiva a autorização centralizada. |
| `src/lib/database.ts`, `db/migrations/`, `scripts/{database,migrate,create-admin}.mjs` | KEEP + ADAPT | Manter caminho legado operacional até aceite. Novos repositórios e migrations em `packages/database`; CLI e orquestração em `infra/scripts` ou entry points da API. Guardar SQL e checksum anteriores como histórico. |
| `scripts/tests/`, `scripts/test-*.mjs` | KEEP + ADAPT | Manter baseline durante a migração, portar cobertura para Vitest/Playwright e adicionar contratos e isolamento. |
| `package*.json`, `astro.config.mjs`, `tsconfig.json`, `.env.example`, `.gitignore`, README | ADAPT, REPLACE lock npm | Importar lock npm e validar resolução no GOAL da fundação, confirmar builds e binding Argon2 Linux, então versionar um único `pnpm-lock.yaml`. Config Astro vai junto da aplicação; scripts de operação e salvaguardas atualizados na troca. |
| API Nest e escola | Fundação no GOAL 01 | Health e placeholder. Módulos, estoque, links, infraestrutura definitiva e CI são entregas futuras. |

## Dados, contas e sessões

1. Identificar ambiente e versão, proprietários, backups, migrations/checksums, contagens, UUIDs, contas ativas e estado das sessões. Fazer isso com autorização para o ambiente e sem exportar conteúdo pessoal, hashes, tokens ou URLs para logs. Ensaiar restore e import em banco isolado. Nenhuma ação é pressuposta em produção pela auditoria.
2. Provisionar os três bancos e papéis separados. Aplicar migrations revisadas por banco com o papel migrator. Importar `admin_users` pelo CLI após aprovar a organização, preservando UUIDs, timestamps, estado, e-mail normalizado e PHC Argon2id. Converter o papel admin em vínculo Automotive explícito. Preservar `schema_migrations` e o SQL histórico como trilha do legado.
3. Os bancos de negócio começam com schemas autorizados. Não há tabela de veículos a importar. Mantenha dados fictícios exclusivamente na fonte demonstrativa enquanto o catálogo operacional não estiver autorizado. Referências a organizações e atores usam UUID preservado, verificação no servidor e reconciliador. A indisponibilidade do core fecha operações protegidas; não conceder acesso por fallback. Evitar escrita simultânea em bancos. Para efeitos obrigatoriamente separados, gravar estado/intenção durável com idempotência, retentar e reconciliar; projetar compensação para resultados parciais.
4. Antes do corte operacional, reconciliar contagens, integridade, UUIDs e hashes sem expô-los. O fluxo central e o rollback foram verificados em Docker e Chromium com dados descartáveis. HTTPS no proxy e dados reais exigem validação no ambiente autorizado.
5. O modo core exige novo login. As sessões e os limites de tentativas legados permanecem na origem. Na reversão, usar outro `APP_SECRET` para invalidar sessões legadas emitidas antes do corte.
6. Preferir janela curta de bloqueio de mutações, snapshot final, import incremental e paridade de leitura antes de apontar Caddy para o novo backend. Guardar versão e banco anteriores. Enquanto não houver novas mutações, retornar o roteamento e reautenticar conforme necessário. Após novas mutações, congelar escrita e reconciliar o delta com plano testado antes de retornar, sem simplesmente restaurar por cima. Manter backups cifrados externos e exercer restauração em instância separada; RPO/RTO e janela dependem de aprovação.

## Paridade e decisões pendentes

Validar links, URLs, códigos HTTP, cabeçalhos, destinos de redirects e assets públicos contra o legado, incluindo variantes de barra e acesso direto ao admin. Preservar fallback de formulário durante coexistência. Revisar visual com screenshots de referência e teclado/movimento reduzido nas larguras prescritas. Quando o catálogo mudar de fonte, trocar atrás do contrato do repositório e manter retorno à versão anterior, com tratamento explícito de catálogo vazio ou API indisponível. Nunca usar fixtures como fallback de estoque operacional.

Domínios, catálogo real, fotos, identidade da escola, perfis de negócio, tratamento de dados de alunos e retenção, serviços de produção e janela de corte continuam pendentes. Fixação de versões finais é do GOAL que introduzir cada dependência. O corte operacional exige organização aprovada, configuração do ambiente e reconciliação da origem real.
