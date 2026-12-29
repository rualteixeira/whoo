# Whoo: decisões

Cada decisão diz de onde vem, o que se escolheu e o que custa mudar. As marcadas "provisória" respondem a pontos que o documento de requisitos deixa em aberto. Foram escolhidas por serem prudentes e fáceis de mudar, e devem ser revistas quando houver resposta.

Aprovadas na fase 0, a 2026-12-22.

## Regras de acesso e domínio

### D-01. Validação de níveis (provisória)

- Contradição: o RF05 diz "líder ou requisitante", o RF32 diz "o team lead valida a sua equipa", as decisões tomadas dizem "a validação fica para definir depois" e as questões em aberto voltam a perguntar quem valida e se é obrigatório.
- Decisão: a validação é opcional e só a chefia direta pode validar, como no RF32. A regra fica numa só função de permissões na API.
- Para mudar: alterar essa função e os testes dela.

### D-02. Quem vê os níveis de um colaborador (provisória)

- Em aberto no documento.
- Decisão: veem os níveis o próprio, a chefia (cadeia acima), o requisitante, o gestor de recursos e o admin. Um colaborador sem outro papel não pesquisa outras pessoas. O histórico de autoavaliações antigas e os comentários só os vê o próprio.
- Para mudar: matriz de permissões num só sítio da API.

### D-03. Origem da disponibilidade (provisória)

- Em aberto no documento.
- Decisão: o colaborador declara-a na app e o gestor de recursos também a pode mudar, com auditoria. Fica atrás de um adaptador, para mais tarde vir de uma ferramenta de planeamento. Atribuir alguém a um pedido não muda a disponibilidade (o protótipo muda).

### D-04. Frescura

- Contradição: o RF09 e a proposta 3 falam de "há quanto tempo o perfil foi atualizado", e o RF17 fala de data por competência.
- Decisão: a data de confirmação guarda-se por competência. Na pesquisa mostra-se a confirmação mais antiga entre as competências procuradas, ou a última revisão do perfil quando não se procura nenhuma. Fica assinalado com mais de 3 meses (o protótipo usa "3 ou mais"). O limiar está em `configuracao_area`.

### D-05. Resposta "Não" no filtro de uma área

- Regra: "Não" equivale a nível 0 em toda a área. Também não se pode inventar um nível.
- Decisão: grava uma avaliação 0, com fonte `filtro_area`, para cada item da área **naquele momento**, e guarda a resposta ao filtro. Um item acrescentado depois fica "sem resposta" e entra na próxima revisão.

### D-06. Tipos de competência

- Contradição: o modelo de dados lista conhecimento, ferramenta, norma, setor e idioma; a secção do catálogo lista atividade ou prática, ferramenta ou tecnologia, setor, idioma e ferramentas internas.
- Decisão: juntar as duas listas (prática, conhecimento, ferramenta, norma, setor, idioma, interna), guardadas como dados.

### D-07. Transições do pedido

- Decisão: aberto → em avaliação com a primeira proposta ou à mão; → satisfeito sozinho quando o número de atribuídos chega à quantidade; → fechado sem satisfação à mão, com motivo obrigatório. Os estados finais não reabrem na v1: cria-se um pedido novo.

### D-08. Quem aceita ou rejeita uma atribuição (provisória)

- O documento lista os estados (proposto, aceite, rejeitado, atribuído) sem dizer quem decide.
- Decisão: o gestor de recursos regista a decisão, com autor e data. O colaborador não tem fluxo próprio na v1.

### D-09. Atribuição de papéis

- Decisão: o admin gere os papéis (requisitante, gestor de recursos, gestor de competências/admin) na app. O primeiro admin vem de uma variável de ambiente com o ID Entra. Todos são colaboradores. O team lead não é um papel guardado: deduz-se de ter pessoas a reportar no Entra.

### D-10. Clientes, oportunidades e projetos (provisória)

- O formato da lista oficial ainda não é conhecido.
- Decisão: texto livre no pedido até chegar a lista; depois, um adaptador e uma migração que liga os textos à lista.

### D-11. Certificações na v1

- Contradição: "fora de âmbito como fluxo próprio, só se regista o resultado" e uma questão em aberto, mas o RF29 pede um alerta de expiração.
- Decisão: registo simples com os campos do RF29 e um alerta de expiração (fase 6). Sem fluxo de aprovação.

### D-12. Lista de interesses (provisória)

- A lista da pergunta 18 do F05 não coincide com as áreas do catálogo.
- Decisão: uma só lista, a das áreas do catálogo, como o documento sugere.

### D-13. Quem é "o gestor" do RF19

- Decisão: a chefia vê a sua cadeia e o admin vê toda a área. O ecrã mostra o aviso de que não serve para avaliação de desempenho.

### D-14. Pessoas que saem (provisória)

- A retenção está por decidir com o responsável de proteção de dados.
- Decisão: quem deixa de estar na hierarquia passa a inativo, não aparece na pesquisa e mantém os dados até haver um prazo de retenção.

### D-15. Pertença à área

- Decisão já tomada no documento: pertence à área quem está abaixo do responsável na hierarquia do Entra.
- Implementação: o ID Entra do responsável fica em `configuracao_area`, nunca no código. Cada pessoa pertence a uma só área.

### D-16. Língua dos identificadores

- Decisão: nomes do domínio em português, como os módulos do AGENTS.md (`pedido`, `avaliacao`, `competencia`), em snake_case nas tabelas e camelCase no TypeScript. Termos técnicos ficam em inglês.

### D-17. Definição dos níveis 0 a 4 (provisória)

- Ainda por definir.
- Decisão: a descrição de cada nível é um campo de `escala_valor`; até haver texto, a interface mostra "definição por confirmar".

### D-21. Prioridades elevadas a Must

- RF04 (nada se sobrescreve), RF15 (motivo ao fechar sem satisfação) e RF24 (auditoria) são Should no documento, mas as regras do projeto exigem-nos. Ficam como Must.

### D-27. Idiomas sem filtro e sem N/A

- Contradição: a regra 5 diz que "Não" vale 0 em todos os itens da área, mas a escala CEFR não tem 0. O protótipo também não põe filtro nos idiomas, mas aceita N/A.
- Decisão: a área de idiomas não tem pergunta de filtro, e os idiomas só aceitam A1 a C2. Quem não fala um idioma deixa-o sem resposta. O filtro é um campo da área (`tem_filtro`); "Não" grava 0 só nos itens de escala 0 a 4.
- Para mudar: ligar o filtro na área e decidir o que "Não" grava nos idiomas.
- Confirmada a 2026-12-23.

### D-28. Rever uma área confirma o que não mudou

- Decisão: ao abrir uma área sem rascunho, o questionário vem preenchido com os valores atuais. Guardar acrescenta uma confirmação para cada valor igual e uma declaração para cada valor diferente. Os itens deixados em branco não geram nada. Confirmar uma só competência continua a ser um clique.
- Confirmada a 2026-12-23.

### D-29. Valor atual calculado no serviço

- Decisão: o valor atual de cada competência calcula-se no serviço de avaliações, e não numa vista SQL. As avaliações de uma competência fundida contam para a canónica, que o serviço do catálogo indica. Assim, o módulo de avaliações não lê as tabelas do catálogo.
- Nota: `revisao_area` substitui a `resposta_filtro` do plano. Guarda a resposta ao filtro (null nas áreas sem filtro) e a data de cada gravação de uma área.

### D-31. Quando um nível deixa de estar validado (provisória)

- Em aberto no documento: o RF05 não diz o que acontece à validação quando o nível muda.
- Decisão: a validação é uma avaliação do tipo `validacao`, acrescentada pela chefia direta com o mesmo valor que o atual. Um nível está validado se a última validação tiver o valor atual e for posterior à última declaração. Confirmar sem mudar mantém a validação; declarar outro valor volta a "declarado". N/A e sem resposta não se validam; o 0 valida-se.
- Para mudar: `calcularValidacoes` no serviço de avaliações e os testes dela.
- Confirmada a 2026-12-29.

### D-32. Âmbito da pesquisa de um team lead (provisória)

- Em aberto no documento: a D-02 diz que um colaborador sem outro papel não pesquisa, mas não diz o que pesquisa um team lead.
- Decisão: quem tem papel de requisitante, gestor de recursos ou admin pesquisa toda a área. Um team lead sem outro papel pesquisa só as pessoas abaixo dele na hierarquia (a equipa direta e as equipas das chefias abaixo). A resposta diz o âmbito (`area` ou `equipa`), e o ecrã mostra "Vês só a tua equipa".
- Para mudar: `pesquisarAreaToda` em `acesso/permissoes.ts`.
- Confirmada a 2026-12-29.

### D-33. Ordenação por adequação

- Decisão: em cada condição conta a melhor alternativa que a pessoa cumpre. A adequação é a soma, em todas as condições, de quantos níveis a pessoa está acima do mínimo, mais 0,5 se esse nível estiver validado. Ordena-se por adequação, depois pelo perfil mais recente e depois pelo nome. Sem condições, ordena-se só pelo nome e mostram-se as 3 competências mais fortes de cada pessoa.
- Porquê não uma percentagem, como no protótipo: dividir pelo máximo da escala dá o mesmo peso a um mínimo de 1 e a um mínimo de 4, e esconde que a pessoa está acima do pedido. O valor serve só para ordenar, por isso o ecrã não o mostra.
- Confirmada a 2026-12-29.

### D-34. Modelo da disponibilidade (provisória)

- Decisão: cada pessoa tem um registo com estado (disponível, em projeto ou indisponível), uma data opcional e uma nota curta. A data é "a partir de" quando a pessoa está disponível e "até" quando está em projeto. Indisponível não leva data. Na pesquisa, "disponível até X" aceita quem está disponível sem data ou com data até X, e quem está em projeto com data de fim até X. Sem registo, a pessoa não passa no filtro e o ecrã diz "Sem informação" (regra 4).
- Para mudar: `disponivelAte` em `pessoas/disponibilidade.ts`. Quando houver uma ferramenta de planeamento (D-03), entra como adaptador desta tabela.
- Confirmada a 2026-12-29.

### D-35. Quem faz o quê num pedido (provisória)

- Em aberto no documento: a D-08 diz que o gestor de recursos decide, mas não diz quem propõe, quem fecha, nem se uma decisão se pode desfazer.
- Decisão:
  - o requisitante e o gestor de recursos criam pedidos e propõem candidatos;
  - só o gestor de recursos aceita, rejeita e atribui, passa um pedido a "em avaliação" e fecha-o sem satisfação;
  - o admin vê os pedidos mas não age; um colaborador ou um team lead sem papel não os vê;
  - proposto passa a aceite, rejeitado ou atribuído; aceite passa a rejeitado ou atribuído; rejeitado e atribuído são finais, e a mesma pessoa não volta a ser proposta no mesmo pedido.
- Para mudar: `pode` em `acesso/permissoes.ts` e `DECISOES_POSSIVEIS` em `contracts/pedidos.ts`.
- Confirmada a 2026-12-29.

### D-36. Perfil pretendido, duração e sugestões (provisória)

- Em aberto no documento: o RF11 pede "competências e níveis" e "duração" sem dizer o formato.
- Decisão:
  - o perfil pretendido usa as mesmas condições da pesquisa (E entre condições, OU dentro de cada uma, mínimo por competência), para os candidatos sugeridos serem exatamente uma pesquisa (RF12);
  - guarda-se a competência canónica e o perfil não se altera depois de criado;
  - a duração é em meses inteiros, de 1 a 60;
  - as sugestões podem limitar-se a quem está livre na data de início (D-34). Os mais adequados aparecem primeiro; o ecrã mostra os 10 primeiros.
- Para mudar: o perfil e a duração estão na migração `0007_pedidos.sql`; mudar o formato exige uma migração nova.
- Confirmada a 2026-12-29.

### D-38. Quando termina um projeto (provisória)

- Em aberto no documento: o RF18 pede um convite "no fim de um projeto", mas o Whoo não guarda projetos, só pedidos.
- Decisão: um projeto termina na data de início mais a duração de um pedido satisfeito. Cada pessoa atribuída recebe um convite para rever as competências do pedido, uma só vez por pedido, se o fim calhar nos últimos 30 dias. Pedidos fechados sem satisfação não geram convite.
- Para mudar: `projetosTerminados` em `modulos/pedidos/servico.ts` e `JANELA_FIM_PROJETO_DIAS` em `modulos/notificacoes/servico.ts`.
- Confirmada a 2026-12-29.

### D-39. Lembrete trimestral e cópia ao team lead (provisória)

- Em aberto no documento: o RF17 e o RF32 não dizem o que leva o lembrete nem o que vê o team lead.
- Decisão:
  - no máximo um lembrete por pessoa e por trimestre, só com as competências ativas confirmadas há mais de 3 meses (D-04); quem não tem nada antigo não recebe;
  - quem nunca respondeu não recebe o lembrete trimestral, porque não tem nada para confirmar, mas aparece como "sem respostas" no RF19;
  - a cópia vai à chefia direta ativa e só diz quantas competências estão por confirmar, nunca quais nem os níveis, com o aviso de que não serve para avaliação de desempenho.
- Para mudar: `gerarLembretes` em `modulos/notificacoes/servico.ts`.
- Confirmada a 2026-12-29.

### D-40. Envio das notificações e convites respondidos (provisória)

- Em aberto no documento: o canal (Teams ou email) e quando um convite deixa de estar por responder.
- Decisão:
  - as notificações ficam numa tabela (caixa de saída) e um adaptador envia-as. Sem acesso ao Teams nem ao email, há dois adaptadores: `simulado` (só em desenvolvimento e testes; marca como enviada e não envia nada) e `desligado` (ficam pendentes). Em produção o `simulado` recusa-se a arrancar e o modo por omissão é `desligado`;
  - o envio corre a cada 5 minutos, com até 5 tentativas; a geração dos lembretes e dos convites de fim de projeto corre todos os dias às 9h00 (Lisboa). O admin pode correr tudo à mão, e isso fica na auditoria;
  - um convite fica respondido para cada competência confirmada ou alterada depois dele; "Rever competências" mostra os convites dos últimos 6 meses;
  - o texto das mensagens nunca leva níveis.
- Para mudar: `WHOO_NOTIFICACOES` e um adaptador novo em `modulos/notificacoes/canal.ts`.
- Confirmada a 2026-12-29.

### D-41. O que mostra o relatório de perfis em atraso (provisória)

- Complementa a D-13. O relatório só mostra contagens e datas: competências respondidas, por confirmar e a data da última revisão. Nunca mostra níveis.
- Estados: "em atraso" (alguma competência com mais de 3 meses), "sem respostas" e "em dia".
- Um team lead é quem tem alguém ativo abaixo de si no Entra ID.
- Confirmada a 2026-12-29.

### D-42. Certificações (provisória)

- Complementa a D-11. Cada pessoa regista as suas, sem aprovação: obtidas, em preparação e de interesse, com designação, entidade, ano, validade, a marca "não expira" e identificador.
- Decisão:
  - a situação calcula-se sempre a partir da validade e não se guarda: válida, a expirar (nos próximos 90 dias), expirada, ou "validade por confirmar" quando não há data nem a marca "não expira" (é o "por confirmar" do F05). Nunca se inventa uma validade;
  - o alerta aparece no ecrã a 90 dias, e há uma notificação por certificação e validade a 60 dias, gerada às 9h00 com os lembretes (D-40);
  - na ficha aparecem as obtidas e em preparação; as de interesse só as vê o próprio.
- Para mudar: `DIAS_AVISO_EXPIRACAO` em `contracts/desenvolvimento.ts` e `DIAS_ALERTA_CERTIFICACAO` em `modulos/notificacoes/servico.ts`.
- Confirmada a 2026-12-29.

### D-43. Propostas de competências (provisória)

- Em aberto no documento: "quem é o dono do catálogo e quem aprova as competências propostas". O RF25 diz "o gestor do catálogo".
- Decisão:
  - quem decide é o gestor de competências (o papel de admin que já gere o catálogo, D-09);
  - o texto separa-se por vírgulas, ponto e vírgula ou linhas; o que já existe no catálogo (pelo nome, sem ligar a maiúsculas nem acentos) não vira proposta e a pessoa é encaminhada para responder;
  - as propostas iguais de várias pessoas juntam-se e decidem-se de uma vez; o gestor vê quantas pessoas propuseram, mas não quem;
  - aprovar cria a competência num grupo escolhido; juntar liga a proposta a uma competência existente; rejeitar exige motivo, que a pessoa vê. As propostas não se apagam.
- Para mudar: `pode.gerirCatalogo` em `acesso/permissoes.ts` e `modulos/catalogo/propostas.ts`.
- Confirmada a 2026-12-29.

### D-44. Interesses, funções futuras e idiomas (provisória)

- Complementa a D-12. Os interesses são por área do catálogo: quero desenvolver, prioridade nos próximos 12 meses, e posso dar formação ou mentoria. Há também as funções futuras e, para os idiomas, língua materna e uso profissional (separados do nível CEFR, D-27).
- Decisão sobre quem vê:
  - "Formação e mentoria" (quem se ofereceu) é visível para toda a área, porque cada pessoa escolheu aparecer; só quem pesquisa abre a ficha (D-02);
  - o que a pessoa quer desenvolver só o veem o próprio, a cadeia de chefias acima e o admin; não é para a alocação a pedidos.
- Ficaram de fora as "modalidades de aprendizagem" do F05, até se conhecer o formato da exportação (fase 8).
- Para mudar: `pode.verInteressesDe` em `acesso/permissoes.ts`.
- Confirmada a 2026-12-29.

### D-45. Sugestões a partir do CV (provisória)

- Decisão:
  - o ficheiro lê-se no browser e só o texto vai para a API, que procura os nomes do catálogo como palavras inteiras (sem ligar a maiúsculas nem acentos, ignorando nomes de uma letra) e não guarda nem regista o texto;
  - aceita .docx, .txt e texto colado. O .docx lê-se sem bibliotecas novas. PDF não: exige uma biblioteca, que fica por decidir;
  - nunca se sugere um nível: a pessoa indica-o no questionário (RF31);
  - não há sinónimos: "API testing" não encontra "Testes de API REST".
- Para mudar: `competenciasNoTexto` em `modulos/catalogo/propostas.ts` e `apps/web/src/docx.ts`.
- Confirmada a 2026-12-29.

### D-46. O que é uma lacuna no mapa de competências (provisória)

- Em aberto no documento: o RF20 pede "competências e lacunas por área e por função", mas não diz o que é uma lacuna.
- Decisão:
  - uma competência é lacuna quando há menos de N pessoas com nível M ou mais; M e N escolhem-se no ecrã (por omissão 3 e 2), porque a definição dos níveis ainda é provisória (D-17);
  - N/A e sem resposta contam à parte e nunca como 0 (regras 3 e 4); o "Não" no filtro de área conta como 0 (regra 5);
  - os idiomas (CEFR) mostram a distribuição de A1 a C2, mas não entram nas lacunas;
  - cada competência canónica conta uma vez nos totais, mesmo que esteja em várias áreas (RF26);
  - por função é a função atual da caracterização (F01); quem não a indicou aparece em "Sem função indicada";
  - quem pesquisa a área vê a área; um team lead vê a sua equipa (D-02). Só contagens, sem nomes, com o aviso de que não serve para avaliação de desempenho.
- Para mudar: `mapaCompetencias` em `modulos/relatorios/servico.ts` e `pode.verMapaCompetencias`.
- Confirmada a 2026-12-29.

### D-47. Indicadores de pedidos (provisória)

- Decisão:
  - contam os pedidos criados no período, pelo dia de criação em Lisboa, e o que lhes aconteceu depois;
  - a taxa de satisfação é satisfeitos a dividir por fechados (satisfeitos ou fechados sem satisfação); os pedidos em curso ainda não contam;
  - o tempo até satisfazer vai da criação até à atribuição da última vaga (quando o pedido fica satisfeito, regra 10); mostra-se a mediana, a média, o mínimo e o máximo;
  - mostram-se também as competências pedidas nos pedidos fechados sem satisfação, que são procura que não se conseguiu servir;
  - veem os indicadores os mesmos papéis que veem os pedidos (D-35).
- Para mudar: `calcularIndicadores` em `modulos/relatorios/servico.ts`.
- Confirmada a 2026-12-29.

### D-48. Exportação para CSV e Excel (provisória)

- Decisão:
  - exportam-se a pesquisa, os perfis em atraso, o mapa de competências e a lista de pedidos dos indicadores; cada exportação usa o mesmo serviço do ecrã e, por isso, as mesmas permissões e o mesmo âmbito;
  - o ficheiro é gerado na API, sem bibliotecas novas (o .xlsx é XML num ZIP feito com o zlib do Node);
  - o CSV abre bem no Excel em português: separador ";", vírgula decimal e UTF-8 com BOM. As células de texto que começam por = + - @ levam um apóstrofo, para não serem lidas como fórmulas; no .xlsx o texto vai sempre como texto;
  - cada exportação fica na auditoria com o relatório, o formato, o número de linhas e os filtros, mas sem os dados exportados;
  - a pesquisa exportada leva os níveis que quem pesquisa já vê no ecrã.
- Para mudar: `modulos/relatorios/folha.ts` e as rotas `.../exportar` em `modulos/relatorios/rotas.ts`.
- Confirmada a 2026-12-29.

### D-49. Carga inicial das exportações do Forms

- Em aberto no documento: o formato da exportação dos formulários e o que fazer com respostas repetidas ou em conflito.
- Decisão:
  - lê uma pasta fora do repositório (o script recusa uma pasta dentro dele) com um ficheiro por formulário, `.xlsx` ou `.csv`, com `F01` a `F05` no nome; a primeira linha são os cabeçalhos, como na exportação do Forms;
  - cada coluna liga-se a uma competência do catálogo pelo nome no fim do cabeçalho; as que não ligam vão para o relatório e corrigem-se com um `colunas.csv` opcional (`coluna;destino`, em que o destino é o nome da competência, `filtro:<código da área>` ou `ignorar`);
  - a pessoa liga-se pelo email ao ID Entra no momento da carga; email sem correspondência ou pessoa inativa rejeita a linha;
  - "N/A", 0 a 4 e A1 a C2 entram como tal; em branco não entra (regras 3 e 4); qualquer outro valor é rejeitado; "Não" no filtro de uma área dá 0 em todos os itens 0 a 4 dessa área (regra 5);
  - se a mesma competência aparece em duas colunas da mesma resposta com valores diferentes, não se carrega nenhum; entre respostas diferentes fica a mais recente; uma linha sem data é rejeitada;
  - o que a pessoa já tem na app, ou de uma carga anterior, não se toca: a app ganha e a carga pode repetir-se;
  - cada avaliação é uma declaração com a data da resposta, fonte `carga_inicial` e autor sistema; tudo numa só transação, com auditoria;
  - por omissão é um ensaio que desfaz tudo no fim; só grava com `--aplicar`;
  - o relatório (`relatorio-carga-*.md`, ignorado pelo git) diz ficheiro, linha, coluna e motivo, sem emails, nomes nem valores.
- Ainda não se carregam: a caracterização do F01, as certificações e os interesses do F05, porque o formato dessas colunas é desconhecido.
- Para mudar: `modulos/avaliacoes/carga.ts` e `carga-pasta.ts`.
- Confirmada a 2026-12-29.

## Projeto e ambiente

### D-18. Requisitos fora do repositório

- Decisão: o documento de requisitos não entra no repositório (contém nomes de pessoas reais). O `docs/PLANO.md` traz um resumo de cada RF; em caso de dúvida, vale o documento original. `docs/requisitos/` fica no `.gitignore`.

### D-19. Base de dados local

- Decisão: Docker Engine dentro do WSL 2 (Ubuntu 24.04), não o Docker Desktop, por causa da licença. O PostgreSQL 17 corre num contentor, com `docker compose`.

### D-20. Integração contínua

- Decisão: Azure DevOps Pipelines (`azure-pipelines.yml`). Sem push nem execução de pipelines sem pedido.

### D-22. pnpm

- Decisão: pnpm 10.34.10 ativado com o corepack na pasta do npm do utilizador (sem permissões de administrador). A versão fica fixada em `packageManager` no `package.json`.
- Porquê não o 12: o binário nativo do pnpm 12 falha a resolução de DNS nesta máquina.

### D-23. Versões fixadas das ferramentas

- Decisão: TypeScript 6.0 e ESLint 9.
- Porquê: o typescript-eslint ainda não suporta o TypeScript 7 e o eslint-plugin-jsx-a11y ainda não suporta o ESLint 10. Rever quando suportarem.

### D-24. pg-boss instalado por migração

- Decisão: o esquema do pg-boss é gerado (`gerar-migracao-pgboss`) para `0002_pgboss.sql` e aplicado pelo dono. A API arranca com `migrate: false`, porque o utilizador da API não pode criar tabelas.

### D-25. Proteção contra CSRF

- Decisão: pedidos com cookie que mudam estado exigem o cabeçalho `x-whoo-pedido: 1`, que o cliente de `contracts` envia sempre. Os pedidos com Bearer não precisam dele.

### D-26. Minificação de CSS com esbuild

- Decisão: `cssMinify: 'esbuild'` no Vite, porque o lightningcss recusa o seletor `::picker(select)` do CSS do protótipo. A regra mantém-se no CSS final.

### D-30. Testes da API com no máximo 6 workers

- Decisão: `maxWorkers: 6` no Vitest da API. Com um worker por núcleo e os outros pacotes em paralelo, houve workers a morrer no arranque (0xC0000409) e bases temporárias órfãs.

### D-37. O Vite do e2e corre ao lado do `pnpm dev`

- Decisão: o e2e arranca o Vite com `--bypass-lock` e uma cache própria (`WHOO_VITE_CACHE`), noutra porta. O Vite 8 recusava arrancar enquanto o `pnpm dev` estava aberto.
- Confirmada a 2026-12-29.

### D-50. A API serve a web na mesma origem

- Decisão: em produção a mesma App Service serve a API em `/api/v1` e a web compilada (`WHOO_PASTA_WEB`). O cookie de sessão fica na mesma origem, sem CORS. Só se servem os ficheiros que existiam no arranque. Todas as respostas levam CSP sem scripts inline (`default-src 'self'`, `frame-ancestors 'none'`, `object-src 'none'`), HSTS, `nosniff`, `Referrer-Policy` e `Permissions-Policy`; os assets com hash ficam em cache um ano e o resto não fica em cache.
- `style-src` aceita `'unsafe-inline'` porque os componentes usam o atributo `style`.
- Para mudar: `apps/api/src/web-estatica.ts`.
- Confirmada a 2026-12-29.

### D-51. Infraestrutura no Azure

- Decisão: Bicep em `infra/` com App Service Linux (Node 24, identidade gerida, só HTTPS), PostgreSQL flexível 17 sem acesso público, numa rede virtual, com TLS obrigatório, Key Vault com RBAC e Log Analytics com Application Insights. Os segredos ficam no Key Vault e a app lê-os por referência. A telemetria vem do agente do App Service, para não acrescentar um SDK. O piloto usa tamanhos pequenos e a produção tamanhos maiores e alta disponibilidade, pelo parâmetro `ambiente`.
- A pipeline valida o Bicep (`az bicep build` e `lint`), mas não faz deploy. O `what-if` e o deploy correm-se à mão, por pedido explícito (ver `infra/README.md`).
- Para mudar: `infra/main.bicep` e `infra/main.parameters.json`.
- Confirmada a 2026-12-29.

## Protótipo

O protótipo extraído em `docs/prototipo/` vale só para o aspeto e os fluxos. Erros a não copiar:

1. Atribuir uma pessoa fecha o pedido mesmo com mais vagas.
2. Só tem três estados de pedido.
3. O novo pedido não pede níveis, data de início nem duração.
4. A pesquisa não tem OU, nem filtros por idioma e anos de experiência.
5. Grava inglês B2 quando a pessoa não respondeu.
6. Ao gravar, descarta o N/A.
7. "Não" numa área não grava nível 0.
8. A frescura é por perfil, não por competência.
9. Qualquer pessoa pode validar um nível.
10. Atribuir muda a disponibilidade.
11. O catálogo e o número de áreas estão no código.
