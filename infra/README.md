# Infraestrutura (Bicep)

`main.bicep` descreve o Whoo no Azure (D-50, D-51). **Nada aqui foi aplicado.** Nenhuma alteração no Azure se faz sem pedido explícito.

| Recurso                                                            | Piloto              | Produção                                   |
| ------------------------------------------------------------------ | ------------------- | ------------------------------------------ |
| App Service Linux, Node 24, identidade gerida, só HTTPS            | B1                  | P1v3                                       |
| PostgreSQL flexível 17, sem acesso público, TLS obrigatório        | B1ms, cópias 7 dias | D2ds_v5, zonas redundantes, cópias 35 dias |
| Key Vault com RBAC, eliminação recuperável e proteção contra purga | standard            | standard                                   |
| Log Analytics e Application Insights (pelo agente do App Service)  | 30 dias             | 90 dias                                    |
| Rede virtual com sub-rede da app e sub-rede delegada do PostgreSQL |                     |                                            |

A mesma App Service serve a API e a web compilada (`WHOO_PASTA_WEB`), na mesma origem e com CSP (D-50).

## Segredos

Os segredos nunca entram no repositório nem em `main.parameters.json`. A app lê-os do Key Vault por referência, com a sua identidade gerida (papel _Key Vault Secrets User_). Os administradores (grupo `grupoAdministradoresId`) criam-nos à mão:

| Segredo no Key Vault       | Variável na app                                                                |
| -------------------------- | ------------------------------------------------------------------------------ |
| `whoo-database-url`        | `DATABASE_URL` (utilizador `whoo_api`, sem `BYPASSRLS`, com `sslmode=require`) |
| `whoo-segredo-cookies`     | `WHOO_SEGREDO_COOKIES` (32 caracteres ou mais)                                 |
| `whoo-entra-client-secret` | `ENTRA_CLIENT_SECRET`                                                          |

A palavra-passe do administrador do PostgreSQL passa-se só no momento do deploy (`senhaAdministradorBd`) e serve apenas para `db:preparar` criar os papéis (`whoo_migrador` e `whoo_api`).

## Validar sem aplicar

Precisa da CLI do Azure (`az`) com o Bicep (`az bicep install`).

```bash
az bicep build --file infra/main.bicep --stdout > /dev/null
az bicep lint --file infra/main.bicep

# Mostra o que mudaria, sem mudar nada:
az deployment group what-if \
  --resource-group <grupo-de-recursos> \
  --template-file infra/main.bicep \
  --parameters infra/main.parameters.json \
  --parameters senhaAdministradorBd=<pedida no momento>
```

Antes do what-if, substitui em `main.parameters.json` os UUID a zeros pelo grupo de administradores e pelo client ID da app registada no Entra ID.

## Depois do primeiro deploy (por pedido explícito)

1. Criar os três segredos no Key Vault.
2. Correr `db:preparar` e `db:migrar` contra o PostgreSQL a partir de um ponto dentro da rede (por exemplo, um job da pipeline com acesso à VNet).
3. Publicar o build (`apps/api/dist`, `apps/web/dist` e `node_modules` de produção) no App Service.
4. Confirmar `GET /api/v1/saude` e o login com o Entra ID.
5. Fazer o ensaio da carga inicial (RF03) e só depois a carga com `--aplicar` (ver `docs/PILOTO.md`).
