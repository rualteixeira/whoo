# Whoo: regras para agentes

O Whoo é o catálogo vivo de competências da área QMDA da Noesis. Responde a três perguntas: quem sabe fazer isto, quem está disponível, e o pedido foi satisfeito?

Os requisitos (RF01 a RF32) estão num documento que não entra no repositório. O resumo de cada RF está em `docs/PLANO.md` e as decisões em `docs/DECISOES.md`. O protótipo está em `docs/prototipo/` e serve só de referência visual. **Se o protótipo e os requisitos não coincidirem, valem os requisitos.**

## Stack

| Parte | Escolha |
|---|---|
| Linguagem | TypeScript em modo `strict`, Node 24 LTS, pnpm workspaces |
| Web | React + Vite |
| API | Fastify, com validação Zod |
| Dados | PostgreSQL, Drizzle, migrações SQL no repositório |
| Tarefas em segundo plano | pg-boss |
| Login | Entra ID (OpenID Connect) |
| Pessoas e chefias | Microsoft Graph, sincronizado todas as noites |
| Testes | Vitest, Playwright, axe |
| Azure | App Service, Key Vault, Application Insights, Bicep |

Não acrescentes frameworks, serviços ou bases de dados sem um ticket que o decida.

## Estrutura

```
apps/api/            Fastify, um módulo por domínio
apps/web/            React
apps/mobile/         reservado para a app móvel; não criar sem ticket
packages/contracts/  esquemas Zod, tipos e cliente da API, partilhados
infra/               Bicep
docs/                plano, decisões e protótipo
```

Módulos da API: `pessoas`, `catalogo`, `avaliacoes`, `pesquisa`, `pedidos`, `notificacoes`, `relatorios`, `auditoria`.

- A lógica de negócio fica em funções de serviço, nunca nas rotas nem nos componentes React.
- Um módulo não acede às tabelas de outro. Chama o serviço dele. Exceção: `pesquisa` e `relatorios` podem ler, sem escrever, tabelas de outros módulos.
- `packages/contracts` não importa nada de `apps/`, nem APIs exclusivas do browser ou do Node, porque a app móvel também o vai usar.

## API

- Todas as rotas ficam em `/api/v1`. Não quebres um contrato publicado: acrescenta campos opcionais ou cria uma versão nova.
- Entradas e saídas são validadas com os esquemas de `packages/contracts`.
- As permissões são verificadas na API. Esconder um botão não é uma permissão.
- A web usa sessão com cookie `HttpOnly`. A app móvel vai usar tokens do Entra ID. As regras de acesso não podem depender do tipo de login.

## Regras de domínio

1. **Área.** Todas as tabelas de negócio têm `area_id`. A API define a área por transação e o Row-Level Security reforça-a. A API liga-se com um utilizador que não é dono das tabelas e não tem `BYPASSRLS`. Cada tabela nova traz um teste que prova o isolamento.
2. **Avaliações.** Só se acrescentam. Nunca faças `UPDATE` ou `DELETE` de uma avaliação. Cada uma guarda nível, data, fonte e autor.
3. **N/A não é zero.** N/A significa "não consigo avaliar"; 0 significa "sem conhecimentos". Nunca convertas um no outro nem apagues o N/A ao gravar.
4. **Sem resposta é sem resposta.** Nunca inventes um nível por omissão.
5. **Filtro de área "Não"** equivale a nível 0 em todos os itens dessa área de competência.
6. **Idiomas** usam CEFR (A1 a C2), num campo separado da escala 0 a 4.
7. **O catálogo é dados.** Áreas, grupos, competências e escalas vêm da base de dados. Não escrevas competências no código.
8. **Competência canónica.** Uma competência pode estar em várias áreas e conta uma só vez.
9. **Frescura por competência.** Cada nível tem a sua data de confirmação. Fica assinalado com mais de 3 meses.
10. **Estados do pedido:** aberto, em avaliação, satisfeito, fechado sem satisfação. O último guarda o motivo. Um pedido só fica satisfeito quando todas as vagas estão atribuídas.
11. **Auditoria.** Mudanças em perfis, avaliações, pedidos e atribuições registam autor e data, na mesma transação.
12. **Chefia.** Vem do Entra ID, é uma só por pessoa e a app não a edita.
13. **Identificadores.** UUID nas entidades e o ID de objeto do Entra nas pessoas. O email pode mudar, por isso não é chave.
14. **Finalidade.** Nada no Whoo serve para avaliação de desempenho.

## Dados pessoais e segredos

- Usa sempre dados fictícios no código, nos testes, nos tickets e nas capturas de ecrã.
- As respostas reais dos formulários F01 a F05 nunca entram no repositório.
- Não escrevas nomes, emails nem níveis nos logs.
- Segredos só em variáveis de ambiente ou no Key Vault.

## Interface

- Textos em português de Portugal.
- WCAG 2.1 AA, teclado incluído. Utilizável num telemóvel.
- Usa as variáveis CSS existentes para as cores e testa os dois temas.
- Confirmar uma competência sem a editar é um só clique.

## Antes de entregar

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm test:e2e   # se mudaste ecrãs ou fluxos
```

- Cada RF do ticket tem pelo menos um teste que o prova.
- As migrações são novas. Nunca edites uma que já esteja em `main`.
- Os testes usam `TEST_DATABASE_URL` e criam a sua própria base de dados temporária, para poderem correr vários tickets ao mesmo tempo.

## Graphify

Se existir `graphify-out/graph.json`, consulta-o antes de ler muitos ficheiros:

```bash
graphify query "o que liga avaliacoes a pesquisa?"
graphify callers nomeDaFuncao
```

Confirma sempre no código. O grafo pode estar desatualizado.

## Por decidir: não assumas

Se o ticket depender de um destes pontos e não trouxer a resposta, para e pergunta no ticket.

- Quem pode ver os níveis de um colaborador.
- De onde vem a disponibilidade.
- Quem valida os níveis e se a validação é obrigatória.
- A definição de cada nível de 0 a 4.
- Quem aprova competências novas.
- O formato da lista oficial de clientes e projetos.
