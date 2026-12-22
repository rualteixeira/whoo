// Gera a migração que instala o esquema do pg-boss. Corre uma vez por versão do pg-boss:
// uma atualização futura gera uma migração NOVA com getMigrationPlans, nunca edita esta.
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { getConstructionPlans } from 'pg-boss';
import { PASTA_MIGRACOES } from '../bd/migrador.ts';
import { ESQUEMA_TAREFAS, OPCOES_INSTALACAO_TAREFAS } from '../tarefas/opcoes.ts';

const destino = path.join(PASTA_MIGRACOES, '0002_pgboss.sql');
const instalacao = getConstructionPlans(ESQUEMA_TAREFAS, OPCOES_INSTALACAO_TAREFAS);

const sql = `-- Gerado por src/scripts/gerar-migracao-pgboss.ts. Não editar.
-- Esquema do pg-boss, instalado pelo dono. As filas do Whoo não usam partition: criá-las só insere linhas.
${instalacao}

GRANT USAGE ON SCHEMA ${ESQUEMA_TAREFAS} TO whoo_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA ${ESQUEMA_TAREFAS} TO whoo_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA ${ESQUEMA_TAREFAS} TO whoo_app;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA ${ESQUEMA_TAREFAS} TO whoo_app;
`;

await writeFile(destino, sql);
console.log(`Escrito ${path.relative(process.cwd(), destino)}`);
