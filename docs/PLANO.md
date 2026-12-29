# Whoo: plano de desenvolvimento

Estado: fases 0 a 7 aprovadas; fase 8 em curso.
Última atualização: 2026-12-29.

O documento de requisitos (rascunho v0.1) não está no repositório; a decisão está registada em [DECISOES.md](DECISOES.md) (D-18). Abaixo fica um resumo de cada RF, só para orientar o trabalho. Em caso de dúvida, vale o documento original. As decisões D-01 a D-22 estão em [DECISOES.md](DECISOES.md).

## Resumo dos requisitos

| RF   | Resumo                                                                                                                    | Prioridade                | Fase                                             |
| ---- | ------------------------------------------------------------------------------------------------------------------------- | ------------------------- | ------------------------------------------------ |
| RF01 | O colaborador vê e edita a caracterização: função atual, anos em TI, anos por especialidade QMDA, outras funções          | Must                      | 2                                                |
| RF02 | Autoavaliação por área: filtro Sim/Não, depois 0 a 4 ou N/A por item; idiomas em A1 a C2; questionário gerado do catálogo | Must                      | 2                                                |
| RF03 | Carga inicial das respostas dos formulários F01 a F05                                                                     | Must                      | 8                                                |
| RF04 | Cada avaliação guarda data, fonte e histórico; nada é sobrescrito                                                         | Should, tratado como Must | 2                                                |
| RF05 | Validação de nível por outra pessoa; distinguir autoavaliação de validado                                                 | Should                    | 3                                                |
| RF06 | O gestor de competências cria, renomeia, funde e descontinua competências e áreas sem perder histórico                    | Must                      | 2                                                |
| RF07 | Pesquisa por uma ou mais competências com nível mínimo, com E e OU                                                        | Must                      | 3                                                |
| RF08 | Filtros: função, idioma e CEFR, anos de experiência, disponibilidade, só validados                                        | Must                      | 3                                                |
| RF09 | Ordenar por adequação e mostrar há quanto tempo o perfil foi atualizado                                                   | Should                    | 3                                                |
| RF10 | Ficha do colaborador: competências por área, níveis, validados, certificações                                             | Must                      | 3                                                |
| RF11 | Criar pedido: cliente ou oportunidade, perfil pretendido (competências e níveis), quantidade, início, duração             | Must                      | 4                                                |
| RF12 | Sugerir candidatos a partir do perfil pretendido                                                                          | Should                    | 4                                                |
| RF13 | Propor e atribuir colaboradores, com quem decidiu e quando                                                                | Must                      | 4                                                |
| RF14 | Estados: aberto, em avaliação, satisfeito, fechado sem satisfação, com histórico                                          | Must                      | 4                                                |
| RF15 | Motivo obrigatório ao fechar sem satisfação                                                                               | Should, tratado como Must | 4                                                |
| RF16 | Lista de pedidos com filtros por estado, requisitante, período e colaborador atribuído                                    | Must                      | 4                                                |
| RF17 | Data da última confirmação por nível; assinalar mais de 3 meses                                                           | Must                      | 2 (dados), 3 e 5 (uso)                           |
| RF18 | Convite de revisão após fim de projeto ou proposta, e lembrete periódico                                                  | Should                    | 5                                                |
| RF19 | Relatório de perfis em atraso para a chefia, sem uso em avaliação de desempenho                                           | Should                    | 5                                                |
| RF20 | Mapa agregado de competências e lacunas por área e função                                                                 | Should                    | 7                                                |
| RF21 | Indicadores de pedidos: tempo até satisfazer e taxa de satisfação                                                         | Could                     | 7                                                |
| RF22 | Exportar pesquisas e relatórios para Excel ou CSV                                                                         | Could                     | 7                                                |
| RF23 | SSO com contas da organização e permissões por papel                                                                      | Must                      | 1                                                |
| RF24 | Auditoria das alterações a perfis, avaliações e pedidos                                                                   | Should, tratado como Must | 1                                                |
| RF25 | Campos de texto livre geram propostas de competência: aprovar, fundir ou rejeitar                                         | Must                      | 6                                                |
| RF26 | Competência canónica em várias áreas, contada uma vez                                                                     | Must                      | 2                                                |
| RF27 | Questionário gerado do catálogo; mudar o catálogo não obriga a mudar a app                                                | Must                      | 2                                                |
| RF28 | Preenchimento por etapas, uma área de cada vez, com rascunho, retoma e progresso                                          | Must                      | 2                                                |
| RF29 | Certificações estruturadas, em preparação e de interesse, com alerta de expiração                                         | Should                    | 6                                                |
| RF30 | Interesses de desenvolvimento e disponibilidade para partilhar conhecimento                                               | Could                     | 6                                                |
| RF31 | Sugerir competências a partir de um CV; o nível é sempre do colaborador                                                   | Could                     | 6                                                |
| RF32 | Hierarquia do Entra ID, uma só chefia; visível e filtrável; o team lead vê a equipa, valida e recebe cópia dos lembretes  | Must                      | 1 (sincronização), 3 (ficha e filtro), 5 (cópia) |

## Requisitos não funcionais que atravessam todas as fases

- Área (multi-tenant): `area_id` em todas as tabelas de negócio, RLS forçado, utilizador da API sem `BYPASSRLS`, teste de isolamento por tabela.
- Finalidade: nada serve para avaliação de desempenho.
- Pesquisa abaixo de 2 segundos com cerca de 500 colaboradores.
- WCAG 2.1 AA, teclado, telemóvel, dois temas, português de Portugal.
- Auditoria com autor e data na mesma transação.
- Só dados fictícios no repositório.

## Modelo de dados (rascunho)

Os nomes do domínio ficam em português e as tabelas em snake_case (D-16).

| Bloco       | Tabelas                                                                                                                                                                                                                                        | Fase |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| Base        | `area` (organização), `configuracao_area`, `pessoa` (ID Entra, chefia só de leitura, estado), `papel_atribuido`, `sessao`, `auditoria`                                                                                                         | 1    |
| Catálogo    | `escala`, `escala_valor`, `tipo_competencia`, `area_competencia` (01 a 30, formulário, filtro), `grupo`, `competencia` (canónica: tipo, escala, estado, `fundida_em`), `competencia_contexto` (competência × grupo), `funcao`, `especialidade` | 2    |
| Perfil      | `perfil`, `perfil_especialidade`, `perfil_funcao_anterior`, `revisao_area` (filtro e data de cada gravação, só se acrescenta), `avaliacao` (só se acrescenta), `rascunho` (por área)                                                           | 2    |
| Pesquisa    | `disponibilidade`, índices e vistas de leitura                                                                                                                                                                                                 | 3    |
| Pedidos     | `pedido`, `pedido_requisito`, `pedido_transicao`, `atribuicao`, `atribuicao_transicao`                                                                                                                                                         | 4    |
| Atualização | `lembrete`, `notificacao`, esquema do pg-boss                                                                                                                                                                                                  | 5    |
| Extras      | `certificacao`, `interesse`, `partilha_conhecimento`, `proposta_competencia`, `sugestao_cv`                                                                                                                                                    | 6    |

`avaliacao` guarda o tipo (declaração, confirmação, validação), o nível 0 a 4, **ou** o CEFR, **ou** N/A, com uma CHECK que obriga a exatamente um, e um trigger que confere o campo com a escala da competência. Guarda também a fonte (autoavaliação, filtro de área, carga inicial, validação), o autor, a data e um comentário. Um trigger e a falta de permissões impedem UPDATE e DELETE.

## Fases

Cada fase tem ramo próprio e commits pequenos. Antes de pedir aprovação, correm lint, typecheck, testes, build e, se houver ecrãs, e2e com axe nos dois temas e em tamanho de telemóvel. O resultado real fica no resumo da fase.

### Fase 0. Análise e plano ✅

- [x] Verificar o ambiente.
- [x] Ler os requisitos (13 páginas) e extrair o protótipo para `docs/prototipo/`.
- [x] Mapear os RF para as fases, rascunhar o modelo de dados e os riscos.
- [x] Registar as contradições e as decisões em `docs/DECISOES.md`.
- [x] Ativar o pnpm (12.30.1, pelo corepack, na pasta do npm do utilizador).
- [x] Instalar o Docker Engine no WSL 2 (Docker 29.1.3, Compose 2.40.3, systemd ligado). PostgreSQL 17.12 num contentor responde ao Windows em `localhost`.

### Fase 1. Base ✅

Tarefas:

- [x] `git init`, ramo `main`, `.gitignore` (inclui `docs/requisitos/`, `.env*`, dados de carga), ramo `fase-1-base`.
- [x] Workspace pnpm: `apps/api`, `apps/web`, `packages/contracts`, `infra`; TypeScript strict, ESLint, Prettier, Vitest.
- [x] `docker compose` com PostgreSQL 17 para desenvolvimento e testes; `TEST_DATABASE_URL` cria uma base temporária por execução.
- [x] Papéis da base de dados: `whoo_owner` (migrações) e `whoo_app` (sem `BYPASSRLS`, sem ser dono).
- [x] Drizzle com migrações SQL: `area`, `configuracao_area`, `pessoa`, `papel_atribuido`, `sessao`, `auditoria`, com RLS forçado.
- [x] Fastify em `/api/v1`, com transação por pedido que faz `set_config('whoo.area_id', …, true)` e o utilizador atual.
- [x] Autenticação: OIDC Entra ID (cookie `HttpOnly`) e Bearer do Entra para a futura app móvel, com as mesmas regras; adaptador de login simulado só com `NODE_ENV=development` e flag explícita, a falhar no arranque em produção.
- [x] Papéis e permissões verificados na API (D-09); team lead deduzido da hierarquia.
- [x] Adaptador Graph simulado e tarefa noturna de sincronização (pg-boss): pessoas, chefia, pertença à área abaixo do responsável (D-15).
- [x] Serviço de auditoria chamado na mesma transação.
- [x] Dados fictícios (seed) com cerca de 30 pessoas, 3 níveis de hierarquia e todos os papéis.
- [x] Web: Vite + React, CSS e temas do protótipo, layout com navegação, ecrã de entrada e seletor de tema.
- [x] `azure-pipelines.yml`: lint, typecheck, testes com PostgreSQL de serviço, build.

Critérios de aceitação:

- `pnpm lint`, `pnpm typecheck`, `pnpm test` e `pnpm build` passam sem erros.
- Teste de isolamento: com a área A definida, a API não lê nem escreve dados da área B em nenhuma tabela da fase.
- Teste: o utilizador `whoo_app` não tem `BYPASSRLS` nem é dono das tabelas.
- Teste: o login simulado recusa arrancar com `NODE_ENV=production`.
- Teste: um pedido sem sessão recebe 401; um papel sem permissão recebe 403 (RF23).
- Teste: uma alteração auditada e o registo de auditoria fazem commit ou rollback juntos (RF24).
- Teste: a sincronização guarda uma só chefia por pessoa, usa o ID Entra como chave e trata a mudança de email (RF32).
- `packages/contracts` passa uma verificação que proíbe imports de `apps/`, do Node e do DOM.
- O ecrã de entrada passa o axe nos dois temas e a 375 px de largura.

Resultado (22/12/2026, ramo `fase-1-base`):

- `pnpm lint`, `pnpm typecheck`, `pnpm build`: sem erros.
- `pnpm test`: contracts 19, API 84 (9 ficheiros, inclui 27 de isolamento), web 6. Todos passam.
- `pnpm test:e2e`: 21 passam e 1 é saltado (o menu de telemóvel não existe no projeto desktop). Axe WCAG 2.1 AA nos dois temas, a 1280 px e 375 px.
- Comparação com o protótipo nos dois temas e em telemóvel: cores, fontes, navegação e cartões iguais. O protótipo não se adapta ao telemóvel (encolhe a página); a app usa a barra de topo com menu que já está no CSS do protótipo.
- A pipeline `azure-pipelines.yml` ainda não correu no Azure DevOps.

### Fase 2. Catálogo, questionário e perfil ✅

Tarefas:

- [x] Migrações `0003_catalogo`, `0004_perfil` e `0005_avaliacoes`, com RLS forçado e chaves compostas `(area_id, id)`.
- [x] Seed com um catálogo fictício pequeno: 7 áreas de 5 formulários, 21 competências, 3 delas em várias áreas, e idiomas em CEFR.
- [x] Administração do catálogo (RF06): criar, renomear, fundir e descontinuar áreas e competências; criar e renomear grupos; pôr uma competência noutro grupo (RF26). Tudo auditado.
- [x] Questionário gerado do catálogo (RF02, RF27): filtro Sim/Não, 0 a 4 ou N/A, CEFR nos idiomas, rascunho automático, retoma e progresso por área (RF28).
- [x] Avaliações só por acrescento (RF04): igual ao atual é confirmação, diferente é declaração; histórico por competência, incluindo as fundidas.
- [x] Confirmação num clique e frescura por competência (RF17).
- [x] Caracterização F01 (RF01): função atual, anos em TI, anos por especialidade, funções anteriores.
- [x] Web: "O meu perfil" e "Catálogo" (gestor de competências), com axe nos dois temas e a 375 px.

Critérios de aceitação:

- RF02, RF27: acrescentar uma área ou um item na base de dados aparece no questionário sem mudar código.
- RF02: idiomas só aceitam A1 a C2; as outras competências só aceitam 0 a 4 ou N/A.
- Regra 3: gravar N/A guarda N/A; ler devolve N/A, não 0 nem vazio.
- Regra 4: um item sem resposta não gera avaliação.
- D-05: "Não" numa área grava 0 só para os itens dessa área naquele momento.
- RF04: UPDATE e DELETE em `avaliacao` falham com o utilizador da API; o histórico mostra todas as versões.
- RF06: fundir duas competências mantém o histórico das duas; descontinuar tira do questionário e mantém o histórico.
- RF17: cada competência mostra a sua data de confirmação; confirmar sem editar é um clique e cria uma avaliação do tipo confirmação.
- RF26: uma competência em duas áreas aparece nas duas e é contada uma vez.
- RF28: sair a meio e voltar retoma o rascunho na mesma área; o progresso por área bate certo.
- E2E e axe do questionário nos dois temas e em telemóvel.

Resultado (22/12/2026, ramo `fase-2-catalogo`):

- `pnpm lint`, `pnpm typecheck`, `pnpm build`: sem erros.
- `pnpm test`: contracts 25, API 195 (12 ficheiros; 100 de isolamento em 20 tabelas), web 6. Todos passam.
- `pnpm test:e2e`: 41 passam e 1 é saltado. Numa das execuções, o Chromium caiu ao abrir uma página (`Target crashed`); a execução seguinte passou.
- Cada critério tem testes em `apps/api/test/catalogo.test.ts`, `avaliacoes.test.ts`, `perfil.test.ts` e `isolamento.test.ts`, e em `apps/web/e2e/perfil.spec.ts`.
- Comparação com o protótipo: fichas de área, barra de progresso, opções e filtro iguais. Diferenças de propósito: guarda-se por área e não o perfil inteiro, há rascunho, os idiomas não têm N/A e há a caracterização F01, que o protótipo não tem.

Falta para fases seguintes: validação de níveis (RF05, fase 3); língua materna e "uso profissional" dos idiomas do F05 (fase 6, com o resto do F05); propostas de competências a partir do texto livre (RF25, fase 6).

### Fase 3. Pesquisa e ficha do colaborador ✅

Tarefas:

- [x] Migração `0006_disponibilidade`, com RLS forçado e teste de isolamento; índices para ler as avaliações por competência.
- [x] Permissões numa só função (D-01, D-02, D-32): pesquisar, pesquisar a área toda, ver os níveis de alguém, validar e alterar a disponibilidade.
- [x] Pesquisa (RF07 a RF09): condições E com alternativas OU, mínimos 0 a 4 ou CEFR, filtros por função, chefia (RF32), anos em TI, especialidade, disponibilidade e só validados; ordenação por adequação (D-33) e frescura (D-04).
- [x] Ficha (RF10, RF32): níveis por área, validado ou declarado, datas, caracterização e disponibilidade; certificações vazias até à fase 6.
- [x] Validação pela chefia direta (RF05, D-01, D-31), só por acrescento e auditada.
- [x] Disponibilidade (D-03, D-34): a própria pessoa ou o gestor de recursos, com auditoria.
- [x] Carga fictícia de desenvolvimento: avaliações, validações, perfis e disponibilidades determinísticos, sem tocar nas pessoas dos e2e do perfil.
- [x] Web: "Pesquisa" (só para quem pode pesquisar), ficha `#/pessoa/<id>` e "A tua disponibilidade" em "O meu perfil". No telemóvel, as tabelas passam a cartões.

Critérios de aceitação:

- RF07: E e OU entre competências, cada uma com o seu nível mínimo; N/A e sem resposta nunca contam como 0.
- RF08: filtros por função, idioma e CEFR mínimo, anos de experiência, disponibilidade, só validados e chefia (RF32).
- RF09: ordenação por adequação; frescura e aviso de desatualizado como em D-04.
- RF10: ficha agrupada por área, com níveis, estado validado ou declarado, datas e certificações (vazias até à fase 6).
- RF05: só quem a D-01 autoriza consegue validar, e a API recusa os outros.
- D-02: um colaborador sem outro papel recebe 403 na pesquisa.
- Pesquisa com 500 pessoas fictícias e o catálogo completo de teste abaixo de 2 s.

Resultado (23/12/2026, ramo `fase-3-pesquisa`):

- `pnpm lint`, `pnpm typecheck`, `pnpm build`: sem erros.
- `pnpm test`: contracts 33, API 230 (15 ficheiros), web 6. Todos passam.
- `pnpm test:e2e`: 57 passam e 1 é saltado. Antes disso, duas execuções falharam por causa da máquina: numa, o Chromium caiu (`Target crashed`) e o Vite deixou de responder; noutra, o Vite deixou de responder a meio. Nenhuma das duas era um erro da app.
- Desempenho (`apps/api/test/pesquisa-desempenho.test.ts`): 500 pessoas, 771 competências e mais de 40 000 avaliações. Uma pesquisa com E e OU leva cerca de 0,2 s; sem condições, cerca de 0,75 s.
- Cada critério tem testes em `apps/api/test/pesquisa.test.ts`, `pesquisa-desempenho.test.ts`, `dados-ficticios.test.ts` e `isolamento.test.ts`, em `packages/contracts/test/pesquisa.test.ts` e em `apps/web/e2e/pesquisa.spec.ts`.
- Comparação com o protótipo: tabela de resultados, etiquetas "validado" e "declarado", aviso "Desatualizado", ficha com tabela e coluna lateral, células de nível. Diferenças de propósito:
  - as competências escolhem-se numa lista e não num texto separado por vírgulas, para haver E, OU e mínimo por competência;
  - não se mostra a percentagem de adequação (D-33);
  - não há "Novo pedido" nem "Propor para um pedido", que são da fase 4;
  - no telemóvel, as linhas são cartões. O protótipo não se adapta ao telemóvel.

Falta para fases seguintes: propor alguém a partir da ficha (fase 4); certificações na ficha (fase 6). O filtro por especialidade existe na API, mas ainda não tem campo no ecrã.

### Fase 4. Pedidos, candidatos e atribuições ✅

Tarefas:

- [x] Migração `0007_pedidos`: pedido, perfil pretendido, candidatos e histórico, com RLS forçado e teste de isolamento. O histórico e o perfil pretendido só se acrescentam.
- [x] Pedido (RF11): cliente ou oportunidade em texto livre (D-10), perfil pretendido com E e OU (D-36), quantidade, início, duração e notas.
- [x] Candidatos sugeridos (RF12): a pesquisa do RF07 com o perfil pretendido, com a opção "só disponíveis na data de início".
- [x] Propor, aceitar, rejeitar e atribuir (RF13, D-08, D-35), com quem decidiu e quando.
- [x] Estados (RF14, D-07, regra 10): a primeira proposta passa a "em avaliação"; fica satisfeito sozinho quando todas as vagas estão atribuídas; fechar sem satisfação exige motivo (RF15). Histórico e auditoria na mesma transação.
- [x] Lista (RF16): percurso por estado com contagens, filtros por requisitante, colaborador atribuído e período de criação.
- [x] Web: "Pedidos de recursos", "Novo pedido", detalhe do pedido e "Propor para um pedido" na ficha.
- [x] Carga fictícia: um pedido em cada estado.

Critérios de aceitação:

- RF11: o pedido exige cliente ou oportunidade, pelo menos uma competência com nível, quantidade, início e duração.
- RF12: os candidatos sugeridos usam a mesma lógica da pesquisa.
- RF13: proposta e atribuição guardam quem decidiu e quando.
- RF14: com 2 vagas e 1 pessoa atribuída, o pedido não fica satisfeito; com 2, fica. Todas as transições ficam em histórico.
- RF15: fechar sem satisfação sem motivo é recusado pela API.
- RF16: filtros por estado, requisitante, período e colaborador atribuído.
- Atribuir não muda a disponibilidade (D-03).

Resultado (29/12/2026, ramo `fase-4-pedidos`):

- `pnpm lint`, `pnpm typecheck`, `pnpm build`: sem erros.
- `pnpm test`: contracts 41, API 274 (16 ficheiros), web 6. Todos passam. A primeira execução completa teve um erro não tratado num worker da API, sem nenhum teste falhado, e deixou uma base temporária órfã, que apaguei. As duas execuções seguintes passaram.
- `pnpm test:e2e`: 71 passam e 1 é saltado, à primeira.
- Cada critério tem testes em `apps/api/test/pedidos.test.ts`, `isolamento.test.ts` e `dados-ficticios.test.ts`, em `packages/contracts/test/pedidos.test.ts` e em `apps/web/e2e/pedidos.spec.ts`.
- Comparação com o protótipo: percurso por estado com contagens, cartões com vagas, etiquetas de estado e "Novo pedido". Diferenças de propósito:
  - quatro estados em vez de três, e "fechado sem satisfação" com motivo;
  - o cartão mostra vagas preenchidas ("1/2") e só fica satisfeito com todas;
  - o novo pedido pede níveis, início e duração;
  - propor e decidir fazem-se no detalhe do pedido, que o protótipo não tem;
  - atribuir não muda a disponibilidade.

Falta: o contador "por satisfazer" ao lado de "Pedidos de recursos" no menu, que o protótipo tem. O convite de revisão a quem é proposto fica para a fase 5 (RF18).

### Fase 5. Atualização, lembretes e notificações ✅

Tarefas:

- [x] Migração `0008_notificacoes`: caixa de saída com RLS forçado, teste de isolamento e uma só notificação por tipo, pessoa e referência.
- [x] Convite após proposta (RF18), na mesma transação da proposta, com as competências pedidas e sem níveis.
- [x] Convite no fim do projeto (RF18, D-38) e lembrete trimestral só com o que tem mais de 3 meses (RF17, D-39).
- [x] Cópia ao team lead só com a contagem e o aviso de finalidade (RF32, D-39).
- [x] Adaptadores `simulado` e `desligado` (D-40); o simulado recusa-se a arrancar em produção. Tarefas pg-boss: geração às 9h00 e envio a cada 5 minutos, com até 5 tentativas.
- [x] Web: "Rever competências" (confirmar num clique, ou abrir a área no questionário), aviso no Início, "Perfis em atraso" (RF19, D-13, D-41) e "Notificações" para o admin, com "Correr lembretes agora" (fica na auditoria).
- [x] Carga fictícia: lembretes do trimestre para os perfis fictícios antigos.

Critérios de aceitação:

- RF17: o lembrete só lista competências ativas confirmadas há mais de 3 meses; não se repete no mesmo trimestre; confirmar é um clique.
- RF18: proposta e fim de projeto geram um convite por pessoa, uma só vez; uma proposta recusada pela API não gera convite.
- RF19: a chefia vê a cadeia abaixo dela, o admin vê a área, os outros recebem 403; só contagens, com o aviso de finalidade.
- RF32: o team lead recebe uma cópia só com a contagem.
- Teams e email simulados, com registo do que seria enviado; nada é enviado.

Resultado (29/12/2026, ramo `fase-5-lembretes`):

- `pnpm lint`, `pnpm typecheck`, `pnpm build`: sem erros.
- `pnpm test`: contracts 43, API 296 (17 ficheiros), web 8. Todos passam à primeira.
- `pnpm test:e2e`: 85 passam e 1 é saltado. Antes disso houve três execuções com falhas, todas corrigidas:
  - o axe recusou `role="status"` numa lista;
  - o teste "propor a partir da ficha" escolhia o pedido antes de a lista acabar de carregar; o componente já não apaga a escolha e o teste confirma a opção antes de clicar;
  - numa execução, o Vite do e2e caiu a meio, por falta de memória, e todos os testes falharam no login. Não ficaram bases órfãs.
- Cada critério tem testes em `apps/api/test/notificacoes.test.ts`, `isolamento.test.ts`, `config.test.ts`, `tarefas.test.ts` e `dados-ficticios.test.ts`, e em `apps/web/e2e/lembretes.spec.ts`.
- Base de desenvolvimento: 0008 aplicada; 5 lembretes e 5 cópias pendentes até a tarefa de envio correr.
- Comparação com o protótipo ("Atualização dos perfis"): cartões com contagens, tabela com colaborador, team lead e data, e o grupo Gestão. Diferenças de propósito:
  - não há "Enviar lembrete" por pessoa nem "a todos": o lembrete é automático e trimestral (D-39); o admin pode correr a geração à mão;
  - a chefia também vê o relatório, só da sua equipa (D-13);
  - o aviso de que não serve para avaliação de desempenho está no topo;
  - há o ecrã "Rever competências" para o colaborador, que o protótipo não tem.

Falta: o contador "por satisfazer" no menu (fase 4) e o contador de perfis em atraso ao lado de "Perfis em atraso", que o protótipo tem. O Teams e o email reais dependem de acesso (D-40).

### Fase 6. Certificações, propostas, interesses e CV ✅

Tarefas:

- [x] Migração `0009_certificacoes_propostas_interesses`: `certificacao`, `proposta_competencia`, `interesse`, `perfil_funcao_futura` e `perfil_idioma`, com RLS forçado e um teste de isolamento por tabela. As propostas não se apagam.
- [x] Certificações (RF29, D-42): obtida, em preparação ou de interesse; situação calculada (válida, a expirar a 90 dias, expirada, por confirmar); só o próprio as altera; auditoria em cada mudança.
- [x] Alerta de expiração a 60 dias (RF29), gerado com os lembretes, uma vez por certificação e validade.
- [x] Propostas de competências (RF25, D-43): o texto livre do questionário é separado e normalizado; o que já existe no catálogo não vira proposta; o gestor de competências aprova (cria a competência), funde ou rejeita com motivo; as propostas iguais decidem-se juntas e o gestor vê a contagem, não os nomes.
- [x] Interesses (RF30, D-44): por área do catálogo (quero desenvolver, prioritário, posso partilhar), funções futuras, língua materna e uso profissional dos idiomas. "Quero desenvolver" só é visível ao próprio, à cadeia acima e ao admin; "Formação e mentoria" mostra a toda a área quem pode partilhar.
- [x] CV (RF31, D-45): .docx, .txt ou texto colado; o .docx lê-se no browser, sem bibliotecas; a API procura os nomes do catálogo, não guarda o texto e nunca sugere nível.
- [x] Ficha (RF10): cartões de certificações e de interesses.
- [x] Web: "Desenvolvimento", "Sugestões do CV", "Formação e mentoria", "Propostas" (só admin), "Propor outras" no fim de cada área do questionário e o alerta de certificações no Início.
- [x] Carga fictícia: certificações, interesses e propostas para algumas pessoas fictícias.

Critérios de aceitação:

- RF29: certificações com todos os campos; alerta de expiração ao próprio.
- RF25: o texto livre gera propostas que o gestor aprova, funde ou rejeita; rejeitar exige motivo.
- RF30: os interesses usam as áreas do catálogo e permitem procurar quem dá formação.
- RF31: o CV sugere competências sem nível; só o colaborador indica o nível, no questionário.

Resultado (29/12/2026, ramo `fase-6-certificacoes`):

- `pnpm lint`, `pnpm typecheck`, `pnpm build`: sem erros.
- `pnpm test`: contracts 58, API 342 (18 ficheiros), web 11. Todos passam. Numa execução em paralelo, o teste "Rever competências mostra o convite…" de `notificacoes.test.ts` falhou uma vez; não se repetiu em 3 execuções seguidas e a causa não foi encontrada.
- `pnpm test:e2e`: duas execuções completas com 98 a passar, 1 saltado e 1 a falhar:
  - na primeira, o teste do RF30 usava a Sofia, que outro teste torna gestora de recursos; passou a usar a Marta;
  - na segunda, "RF11 a RF14" (pedidos, desktop) excedeu os 30 s, com a suite a demorar 12,8 min em vez dos habituais ~6; repetidos sozinhos, pedidos e desenvolvimento passam os 28. Foi lentidão da máquina, não um defeito.
- Cada critério tem testes em `apps/api/test/desenvolvimento.test.ts`, `isolamento.test.ts` e `dados-ficticios.test.ts`, em `packages/contracts/test/desenvolvimento.test.ts`, em `apps/web/test/docx.test.ts` e em `apps/web/e2e/desenvolvimento.spec.ts`.
- Base de desenvolvimento: 0009 aplicada; 6 certificações, 4 propostas, 6 interesses e 1 alerta de expiração pendente.
- Comparação com o protótipo: não tem estes ecrãs. Usam os mesmos cartões, tabelas, etiquetas e formulários; vistos nos dois temas, a 1280 px e a 375 px.

Falta:

- modalidades de aprendizagem preferidas (fora por D-44);
- PDF no CV (precisa de uma biblioteca: por decidir) e sinónimos na procura;
- contadores no menu (propostas pendentes, por satisfazer, perfis em atraso);
- no telemóvel, ao mudar de página, o título fica por baixo da barra de topo (já acontecia antes);
- o botão do ficheiro diz "Choose File", em inglês, porque vem do browser.

### Fase 7. Relatórios e exportação ✅

Tarefas:

- [x] Mapa de competências (RF20, D-46): distribuição de 0 a 4 (ou A1 a C2 nos idiomas), N/A e sem resposta à parte, pessoas com o nível mínimo e lacunas, por área e por função; nível mínimo e mínimo de pessoas escolhidos no ecrã.
- [x] Indicadores de pedidos (RF21, D-47): taxa de satisfação, tempo até satisfazer (mediana, média, mínimo e máximo), por estado, por mês de criação e competências pedidas nos pedidos fechados sem satisfação; filtro por período.
- [x] Exportação CSV e Excel (RF22, D-48) da pesquisa, dos perfis em atraso, do mapa e da lista de pedidos do período; gerada na API, sem bibliotecas novas, com as permissões do ecrã e registo na auditoria.
- [x] Web: "Mapa de competências" (quem pesquisa), "Indicadores de pedidos" (quem vê os pedidos) e botões "Exportar CSV" e "Exportar Excel" na pesquisa e nos três relatórios.
- Sem tabelas novas, por isso sem migração nem testes de isolamento novos: os relatórios só leem.

Critérios de aceitação:

- RF20: contagens por nível e lacunas por área e por função; cada competência canónica conta uma vez; N/A e sem resposta nunca contam como 0; só contagens, sem nomes.
- RF21: tempo até satisfazer e taxa de satisfação, por período.
- RF22: CSV e Excel com as mesmas permissões e o mesmo âmbito do ecrã; sem injeção de fórmulas; cada exportação fica na auditoria sem os dados.

Resultado (29/12/2026, ramo `fase-7-relatorios`):

- `pnpm lint`, `pnpm typecheck`, `pnpm build`: sem erros.
- `pnpm test`: contracts 65, API 364 (19 ficheiros), web 11. Na primeira execução completa falhou 1 teste da API ("filtra por requisitante e conta por estado", em `pedidos.test.ts`); repetida duas vezes, falhou 1 outro ("a proposta guarda quem propôs e quando") e depois passaram os 364. Causa encontrada: o relógio do WSL 2 salta para trás (o registo do kernel mostra várias vezes "Time jumped backwards"), e esses testes comparam horas do `now()` do PostgreSQL. É também a explicação provável da falha intermitente das notificações na fase 6. Não é um defeito do código; em produção o relógio do servidor não salta.
- `pnpm test:e2e`: 115 passam e 1 é saltado, à primeira (4,9 min).
- O .xlsx foi aberto com o openpyxl, sem avisos: cabeçalho a negrito, primeira linha fixa e `=1+1` lido como texto.
- Cada critério tem testes em `apps/api/test/relatorios.test.ts`, `packages/contracts/test/relatorios.test.ts` e `apps/web/e2e/relatorios.spec.ts`.
- Comparação com o protótipo: não tem relatórios. Os ecrãs usam os cartões de resumo, a barra de filtros, as tabelas e as etiquetas que já existem; vistos nos dois temas, a 1280 px e a 375 px. Depois das capturas corrigi o campo "Mínimo de pessoas" (tinha outro aspeto), o alinhamento dos números no telemóvel e o resumo da área de idiomas.

Falta:

- gráficos (o mapa e os indicadores são tabelas e números);
- o mapa por função mostra só a função atual, não as anteriores nem as futuras;
- no telemóvel, as datas aparecem como "mm/dd/yyyy" (vem do browser, como nos pedidos);
- o relógio do WSL 2 na máquina de desenvolvimento.

### Fase 8. Carga inicial, Azure e piloto ⏳

Tarefas:

- [x] Carga inicial (RF03, D-49): lê `.xlsx` ou `.csv` de uma pasta fora do repositório, liga as colunas ao catálogo pelo nome (com `colunas.csv` para as que não ligam), liga as pessoas por email ao ID Entra no momento da carga, distingue N/A, 0 e em branco, aplica o "Não" do filtro como 0, rejeita conflitos, não toca no que já existe na app, grava numa só transação com auditoria e, por omissão, só ensaia.
- [x] Relatório da carga em Markdown, sem emails, nomes nem valores: ficheiro, linha, coluna e motivo.
- [x] Gerador de uma exportação fictícia de F01 a F05 no formato do Forms, com problemas plantados, para ensaiar.
- [x] A API serve a web compilada na mesma origem, com CSP e cabeçalhos de segurança (D-50).
- [x] Bicep: App Service, PostgreSQL 17 privado, Key Vault, Log Analytics e Application Insights; parâmetros sem segredos; validação do Bicep na pipeline (D-51).
- [x] Checklists do piloto (`docs/PILOTO.md`) e do RGPD (`docs/RGPD.md`).
- [ ] `what-if` no Azure: por pedido explícito (a CLI `az` não está instalada nesta máquina).

Critérios de aceitação: o importador lê de uma pasta fora do repositório, liga as pessoas por email ao ID Entra no momento da carga, distingue N/A, 0 e em branco, e produz um relatório de rejeições sem dados pessoais (RF03); ensaio com dados fictícios no formato da exportação; Bicep para App Service, PostgreSQL, Key Vault e Application Insights validado com `what-if` (sem deploy sem pedido); checklist do piloto e do RGPD.

Resultado (29/12/2026, ramo `fase-8-carga-azure`):

- `pnpm lint`, `pnpm typecheck`, `pnpm build`: sem erros.
- `pnpm test`: contracts 65, API 399 (21 ficheiros), web 11. Na primeira execução um worker do Vitest morreu no arranque (código 0xC0000409, como na D-30) e os 4 testes de `auditoria.test.ts` não correram. Na segunda falhou "a proposta guarda quem propôs e quando": o relógio do PostgreSQL, no WSL 2, estava mais de 1 segundo atrás do Node, que corre no Windows (medi entre 0,65 e 0,85 segundos de atraso). Alarguei a tolerância desse teste para 5 segundos. Na terceira execução passaram todos.
- `pnpm test:e2e`: na primeira execução o Vite do e2e (porta 5174) deixou de responder a meio, sem erro no registo; falharam 90, passaram 25 e 1 foi saltado. Na segunda passaram 115 e 1 foi saltado (4,7 min). Não encontrei a causa.
- Não ficaram bases `whoo_teste_%` órfãs.
- RF03: 29 testes em `apps/api/test/carga.test.ts`. Ensaio na base de desenvolvimento com a exportação fictícia: 5 ficheiros, 72 respostas, 14 pessoas, 158 avaliações por gravar, 98 que já existiam e só os problemas plantados no relatório. Nada ficou gravado. O script recusa uma pasta dentro do repositório.
- D-50: 6 testes em `apps/api/test/web-estatica.test.ts`. Com a API a servir `apps/web/dist`, o Chromium entrou e navegou pela pesquisa, pelo mapa, pelos indicadores e pelo perfil sem violações da CSP.
- Bicep: escrito, mas **não validado**. Não há `az` nem `bicep` nesta máquina, por isso não corri `az bicep build`, o `lint` nem o `what-if`. A pipeline passa a validar o Bicep, mas ainda não correu no Azure DevOps.
- Sem ecrãs novos nesta fase, por isso não houve comparação com o protótipo.

Simulado ou por fazer nesta fase:

- a carga foi ensaiada só com dados fictícios; as exportações reais não estão nesta máquina nem entram no repositório;
- a caracterização do F01 e as certificações e os interesses do F05 ainda não são carregados (formato desconhecido, D-49);
- não existe aviso de privacidade nem de finalidade na app: o texto tem de vir do responsável de proteção de dados (`docs/RGPD.md`);
- o Entra ID, o Graph, o Teams e o email continuam simulados; nada foi aplicado no Azure.

## Riscos

| Risco                                                                   | Mitigação                                                                                           |
| ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Prazo: adoção no início de 2027 numa só entrega                         | Fases curtas; Must primeiro; a prioridade diz o que se corta                                        |
| O catálogo real (≈770 itens) não está no documento de requisitos        | Catálogo fictício até haver a exportação dos Forms; o catálogo é dados, por isso entra sem código   |
| Formato da exportação dos Forms desconhecido; respostas incompletas     | Importador por adaptador; ensaio com ficheiro fictício no mesmo formato assim que houver um exemplo |
| Registo da app no Entra, permissões Graph e Teams dependem de terceiros | Adaptadores simulados; lista de permissões pedida cedo                                              |
| RGPD e retenção por decidir                                             | D-14; validação com o responsável de proteção de dados antes da produção                            |
| Relatório de atraso usado como avaliação de desempenho                  | Acesso limitado e aviso de finalidade no ecrã                                                       |
| Licença da fonte ALTIA Eddi para web por confirmar                      | Pilha de fontes de recurso no CSS; confirmar antes do piloto                                        |

## Simulado até haver acesso

Entra ID (login), Microsoft Graph (pessoas e chefias), Teams e email.

- Login: formulário simulado só em `development`/`test` com `WHOO_LOGIN_SIMULADO=1`; noutro ambiente a API não arranca.
- Pessoas: diretório simulado com a organização fictícia de `apps/api/src/modulos/pessoas/dados-ficticios.ts`.
- OIDC do Entra e cliente do Graph estão escritos e testados com servidores falsos, nunca com o serviço real.
- Tokens Bearer: verificados nos testes com um JWKS local.
