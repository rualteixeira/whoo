# Checklist do piloto

O piloto é um grupo pequeno a usar o Whoo com dados reais, com a carga inicial dos formulários ensaiada (requisitos, "Entrega", passo 3). Nada desta lista se faz sem pedido explícito: cada passo que toca no Azure, no Entra ID ou em dados reais é aprovado antes.

## 1. Antes de haver dados reais

- [ ] RGPD validado com o responsável de proteção de dados (ver `docs/RGPD.md`).
- [ ] Definições dos níveis 0 a 4 fechadas e carregadas no catálogo (D-17, ponto "por decidir" do `AGENTS.md`).
- [ ] Catálogo completo (cerca de 770 itens) carregado na base de dados; os nomes das competências coincidem com os cabeçalhos das colunas do Forms, ou há um `colunas.csv` para as que não coincidem (D-49).
- [ ] Decisões provisórias revistas, em especial: quem vê os níveis (D-02), quem valida (D-01), a disponibilidade (D-03, D-34), os clientes e projetos (D-10).
- [ ] Licença da fonte ALTIA Eddi para web confirmada (há fontes de recurso no CSS).
- [ ] Grupo do piloto escolhido: pessoas, chefias, requisitantes e uma gestora de recursos.

## 2. Entra ID e Microsoft Graph

- [ ] App registada no Entra ID, com o URI de redirecionamento `https://<endereço>/api/v1/auth/callback`.
- [ ] Segredo do cliente criado e guardado só no Key Vault (`whoo-entra-client-secret`).
- [ ] Permissões do Graph de aplicação (`User.Read.All` para pessoas e chefias), com consentimento de administrador.
- [ ] ID de objeto do primeiro administrador em `adminInicialOid` (`WHOO_ADMIN_INICIAL_OID`); depois do primeiro arranque, voltar a vazio.
- [ ] Primeira sincronização corrida e conferida: pessoas da área, uma só chefia por pessoa, inativos.
- [ ] Permissões da app móvel (tokens Bearer) só quando houver app móvel.
- [ ] Teams e email: continuam desligados (`WHOO_NOTIFICACOES=desligado`) até haver adaptador real; os lembretes ficam só na app.

## 3. Azure (por pedido explícito)

- [ ] `az bicep build`, `az bicep lint` e `az deployment group what-if` revistos (ver `infra/README.md`).
- [ ] Deploy da infraestrutura.
- [ ] Segredos criados no Key Vault: `whoo-database-url`, `whoo-segredo-cookies`, `whoo-entra-client-secret`.
- [ ] `db:preparar` e `db:migrar` corridos dentro da rede; o utilizador `whoo_api` não tem `BYPASSRLS` nem é dono das tabelas (há teste).
- [ ] Publicação do build; `GET /api/v1/saude` responde; cabeçalhos de segurança e CSP presentes (D-50).
- [ ] Login com uma conta real do grupo do piloto; o login simulado está recusado (a API não arranca com ele em produção).
- [ ] Application Insights recebe pedidos e erros, sem nomes, emails nem níveis nos registos.
- [ ] Cópias de segurança do PostgreSQL ativas e um restauro ensaiado.

## 4. Carga inicial (RF03)

As exportações reais dos formulários F01 a F05 nunca entram no repositório. Ficam numa pasta fora dele, numa máquina com acesso à base de dados.

- [x] Importador e ensaio com dados fictícios no formato da exportação (fase 8, D-49).
- [ ] Exportações reais em `.xlsx` (ou `.csv`) numa pasta fora do repositório, com o nome do formulário no nome do ficheiro (`F01…` a `F05…`).
- [ ] Ensaio (por omissão, sem `--aplicar`): `pnpm --filter @whoo/api carga:inicial -- --pasta <pasta> --area QMDA`.
- [ ] Relatório `relatorio-carga-*.md` revisto: colunas não reconhecidas, competências ambíguas, emails sem correspondência, pessoas inativas, respostas em conflito, linhas sem data, valores inválidos. Corrigir com `colunas.csv` ou no catálogo e repetir o ensaio até as rejeições serem só as esperadas.
- [ ] Confirmar o formato das datas da exportação; se forem mês/dia, usar `--datas mdy`.
- [ ] Carga com `--aplicar`, numa só transação; guardar o relatório fora do repositório.
- [ ] Conferir na app alguns perfis do grupo do piloto, com a própria pessoa: N/A, 0 e sem resposta distintos; idiomas em CEFR; filtro "Não" como 0.
- [ ] Caracterização (F01), certificações e interesses (F05): ainda não são carregados (D-49). Decidir se se carregam ou se cada pessoa os preenche no piloto.

## 5. Durante o piloto

- [ ] Cada pessoa do grupo revê o seu perfil; confirmar uma competência é um só clique.
- [ ] Pesquisa abaixo de 2 segundos com os dados reais.
- [ ] Pelo menos um pedido de recursos completo: aberto, em avaliação, atribuições e satisfeito ou fechado com motivo.
- [ ] Recolher problemas e pedidos de mudança; decidir antes da adoção o que entra.
- [ ] Rever a auditoria e os acessos com o responsável de proteção de dados.

## 6. Antes da adoção

- [ ] Carga das respostas de toda a área QMDA (o mesmo procedimento do ponto 4).
- [ ] Comunicação à área, com o aviso de privacidade e a finalidade.
- [ ] Desligar os formulários do Forms.
