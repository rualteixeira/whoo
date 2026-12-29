# Checklist do RGPD

Os dados do Whoo são pessoais e profissionais. Os requisitos pedem base legal, aviso de privacidade, direito de acesso e retificação pelo próprio colaborador e prazo de retenção de quem sai, **validados com o responsável de proteção de dados antes da produção**. Esta lista não substitui essa validação: diz o que a app já faz e o que falta decidir.

## Por decidir com o responsável de proteção de dados

- [ ] **Base legal** do tratamento (por exemplo, interesse legítimo na gestão de competências e na afetação a projetos). Fica registada aqui e no aviso.
- [ ] **Aviso de privacidade**: texto oficial, onde aparece (no primeiro acesso e num link permanente) e quem o mantém. Ainda não existe na app.
- [ ] **Finalidade**: encontrar pessoas para oportunidades e planear formação. A app não serve para avaliação de desempenho. Tem de constar da política de utilização, como já constava nos formulários.
- [ ] **Retenção de quem sai** (D-14): hoje fica inativo, deixa de aparecer na pesquisa e mantém os dados. Falta o prazo e o que acontece no fim (anonimizar ou apagar).
- [ ] **Avaliações só se acrescentam** (regra 2 do `AGENTS.md`): confirmar que isto é compatível com o direito ao apagamento no fim da retenção, que terá de ser uma operação própria, auditada e fora do uso normal.
- [ ] **Quem vê os níveis** de cada colaborador (D-02 é provisória) e se os requisitantes veem o histórico de autoavaliações antigas (os requisitos dizem "a decidir").
- [ ] **Retenção da auditoria e dos registos** (Log Analytics: 30 dias no piloto e 90 em produção; a auditoria na base fica sem prazo).
- [ ] **Exportações** (D-48): CSV e Excel com dados pessoais saem da app. Regras para quem exporta e onde se guardam.
- [ ] **CV** (RF31, D-45): o ficheiro não é guardado; confirmar que basta.
- [ ] Registo da atividade de tratamento e, se o responsável o pedir, avaliação de impacto.
- [ ] Subcontratante: Azure (região da UE, `westeurope` nos parâmetros).

## O que a app já faz

- [x] Acesso: cada colaborador vê o seu perfil completo, com as datas de confirmação por competência.
- [x] Retificação: cada colaborador corrige a sua caracterização e os seus níveis; uma correção é uma avaliação nova e a antiga fica no histórico (regra 2).
- [x] Minimização: a chefia vem do Entra ID e a app não a edita; o email não é chave; o CV não é guardado.
- [x] Permissões verificadas na API, por papel e por área, com Row-Level Security na base de dados.
- [x] Auditoria de perfis, avaliações, pedidos, atribuições e exportações, com autor e data, na mesma transação.
- [x] Registos sem nomes, emails nem níveis.
- [x] Segredos só no Key Vault; PostgreSQL sem acesso público e com TLS obrigatório; HTTPS obrigatório; CSP e cabeçalhos de segurança.
- [x] Carga inicial: os ficheiros dos formulários ficam fora do repositório e o relatório não leva dados pessoais (D-49).
- [x] Quem sai fica inativo e deixa de aparecer na pesquisa (D-14).

## O que falta na app depois das decisões

- [ ] Aviso de privacidade e de finalidade nos ecrãs (texto oficial).
- [ ] Exportação dos próprios dados pelo colaborador, se o responsável o pedir para o direito de acesso.
- [ ] Tarefa de retenção para quem sai, quando houver prazo.
