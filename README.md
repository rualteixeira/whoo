# Whoo

Catálogo vivo de competências da área QMDA e gestão de pedidos de recursos. _Whoo knows?_

As regras para quem desenvolve estão no [AGENTS.md](AGENTS.md); o plano em [docs/PLANO.md](docs/PLANO.md) e as decisões em [docs/DECISOES.md](docs/DECISOES.md).

## Arrancar em desenvolvimento (Windows com WSL 2, ou Linux)

Precisas de Node 24, pnpm (pelo corepack) e Docker (no Windows, o Docker Engine dentro do WSL 2).

```bash
cp .env.example .env      # valores só para a base local
pnpm install
pnpm db:subir             # PostgreSQL 17 em contentor
pnpm db:preparar          # papéis whoo_owner / whoo_app e a base "whoo"
pnpm db:migrar
pnpm db:seed              # área e pessoas FICTÍCIAS
pnpm dev                  # API em :3000 e web em http://127.0.0.1:5173
```

Em desenvolvimento entra-se com o **login simulado**, escolhendo uma pessoa fictícia. Esse login não existe em produção: a API recusa arrancar com `NODE_ENV=production` e `WHOO_LOGIN_SIMULADO=1`.

## Verificar antes de entregar

```bash
pnpm lint
pnpm typecheck
pnpm test        # cria e apaga bases temporárias a partir de TEST_DATABASE_URL
pnpm build
pnpm test:e2e    # Playwright + axe, nos dois temas e em tamanho de telemóvel
```

## O que está simulado

| Integração         | Em desenvolvimento e testes          | Real (por configurar)                      |
| ------------------ | ------------------------------------ | ------------------------------------------ |
| Login              | Login simulado com pessoas fictícias | Entra ID (OpenID Connect), `ENTRA_*`       |
| Pessoas e chefias  | Diretório simulado em memória        | Microsoft Graph, permissão `User.Read.All` |
| Token da app móvel | Chave local nos testes               | JWKS do Entra ID                           |
