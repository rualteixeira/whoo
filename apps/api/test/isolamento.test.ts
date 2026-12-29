// Regra 1 do AGENTS.md: cada tabela de negócio tem area_id, RLS forçado e um teste de isolamento.
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { abrirSessao } from '../src/acesso/sessoes.ts';
import { AREA_FICTICIA } from '../src/modulos/pessoas/dados-ficticios.ts';
import { AREA_B, criarAmbiente, OID, type Ambiente } from './ajuda/ambiente.ts';

const A = AREA_FICTICIA.id;
const B = AREA_B.id;

let amb: Ambiente;
let clienteDono: pg.Client;

/** Corre SQL como a API (whoo_app), numa transação com a área definida. */
async function comoApi<T extends pg.QueryResultRow>(
  area: string | null,
  sql: string,
  params: unknown[] = [],
) {
  const c = await amb.pool.connect();
  try {
    await c.query('BEGIN');
    await c.query(`SELECT set_config('whoo.area_id', $1, true)`, [area ?? '']);
    const r = await c.query<T>(sql, params);
    await c.query('COMMIT');
    return r;
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
  }
}

async function idsDe(area: string, tabela: string, coluna = 'area_id') {
  return (
    await comoApi<{ area_id: string }>(area, `SELECT ${coluna} AS area_id FROM whoo.${tabela}`)
  ).rows.map((r) => r.area_id);
}

interface Caso {
  tabela: string;
  /** INSERT de uma linha da área B, feito com a área A definida: tem de falhar. */
  inserirNaOutraArea?: () => Promise<unknown>;
  /** UPDATE que tenta mexer nas linhas da área B estando na área A. */
  alterarOutraArea?: string;
  /** DELETE que tenta apagar as linhas da área B estando na área A. */
  apagarOutraArea?: string;
}

let pessoaB: { id: string };

const CASOS: Caso[] = [
  {
    tabela: 'configuracao_area',
    inserirNaOutraArea: () =>
      comoApi(A, `INSERT INTO whoo.configuracao_area (area_id, responsavel_entra_oid) VALUES ($1, $2)`, [
        B,
        randomUUID(),
      ]),
    alterarOutraArea: `UPDATE whoo.configuracao_area SET limiar_frescura_meses = 6 WHERE area_id = '${B}'`,
  },
  {
    tabela: 'pessoa',
    inserirNaOutraArea: () =>
      comoApi(
        A,
        `INSERT INTO whoo.pessoa (area_id, entra_oid, nome, estado, sincronizado_em) VALUES ($1, $2, 'X', 'ativo', now())`,
        [B, randomUUID()],
      ),
    alterarOutraArea: `UPDATE whoo.pessoa SET cargo = 'alterado' WHERE area_id = '${B}'`,
    apagarOutraArea: `DELETE FROM whoo.pessoa WHERE area_id = '${B}'`,
  },
  {
    tabela: 'papel_atribuido',
    inserirNaOutraArea: () =>
      comoApi(
        A,
        `INSERT INTO whoo.papel_atribuido (area_id, pessoa_id, papel) VALUES ($1, $2, 'requisitante')`,
        [B, pessoaB.id],
      ),
    apagarOutraArea: `DELETE FROM whoo.papel_atribuido WHERE area_id = '${B}'`,
  },
  {
    tabela: 'sessao',
    inserirNaOutraArea: () =>
      comoApi(
        A,
        `INSERT INTO whoo.sessao (id_hash, area_id, pessoa_id, origem, expira_em) VALUES ($1, $2, $3, 'simulado', now() + interval '1 hour')`,
        ['f'.repeat(64), B, pessoaB.id],
      ),
    apagarOutraArea: `DELETE FROM whoo.sessao WHERE area_id = '${B}'`,
  },
  {
    tabela: 'auditoria',
    inserirNaOutraArea: () =>
      comoApi(
        A,
        `INSERT INTO whoo.auditoria (area_id, entidade, entidade_id, acao, autor_tipo) VALUES ($1, 'x', 'x', 'x', 'sistema')`,
        [B],
      ),
  },
];

/** INSERT de uma linha na área B, com a área A definida. As referências podem ser inventadas:
 * o RLS recusa antes de qualquer chave estrangeira ser verificada. */
const inserirEmB = (tabela: string, colunas: Record<string, unknown>) => () => {
  const nomes = ['area_id', ...Object.keys(colunas)];
  const valores = [B, ...Object.values(colunas)];
  return comoApi(
    A,
    `INSERT INTO whoo.${tabela} (${nomes.join(', ')}) VALUES (${valores.map((_, i) => `$${i + 1}`).join(', ')})`,
    valores,
  );
};
const r = () => randomUUID();

// Fase 2: catálogo, caracterização e avaliações.
CASOS.push(
  {
    tabela: 'escala',
    inserirNaOutraArea: inserirEmB('escala', { codigo: 'x', nome: 'X', tipo: 'nivel' }),
  },
  {
    tabela: 'escala_valor',
    inserirNaOutraArea: inserirEmB('escala_valor', { escala_id: r(), valor: '9', ordem: 9, nome: 'X' }),
    alterarOutraArea: `UPDATE whoo.escala_valor SET descricao = 'x' WHERE area_id = '${B}'`,
  },
  {
    tabela: 'tipo_competencia',
    inserirNaOutraArea: inserirEmB('tipo_competencia', { codigo: 'x', nome: 'X' }),
  },
  {
    tabela: 'area_competencia',
    inserirNaOutraArea: inserirEmB('area_competencia', {
      codigo: '99',
      nome: 'X',
      ordem: 99,
      tem_filtro: true,
    }),
    alterarOutraArea: `UPDATE whoo.area_competencia SET nome = 'x' WHERE area_id = '${B}'`,
  },
  {
    tabela: 'grupo',
    inserirNaOutraArea: inserirEmB('grupo', { area_competencia_id: r(), nome: 'X', ordem: 1 }),
    alterarOutraArea: `UPDATE whoo.grupo SET nome = 'x' WHERE area_id = '${B}'`,
  },
  {
    tabela: 'competencia',
    inserirNaOutraArea: inserirEmB('competencia', { nome: 'X', tipo: 'pratica', escala_id: r() }),
    alterarOutraArea: `UPDATE whoo.competencia SET nome = 'x' WHERE area_id = '${B}'`,
  },
  {
    tabela: 'competencia_contexto',
    inserirNaOutraArea: inserirEmB('competencia_contexto', { competencia_id: r(), grupo_id: r(), ordem: 1 }),
    alterarOutraArea: `UPDATE whoo.competencia_contexto SET ordem = 99 WHERE area_id = '${B}'`,
    apagarOutraArea: `DELETE FROM whoo.competencia_contexto WHERE area_id = '${B}'`,
  },
  {
    tabela: 'funcao',
    inserirNaOutraArea: inserirEmB('funcao', { nome: 'X', pode_ser_atual: true, ordem: 1 }),
    alterarOutraArea: `UPDATE whoo.funcao SET nome = 'x' WHERE area_id = '${B}'`,
  },
  {
    tabela: 'especialidade',
    inserirNaOutraArea: inserirEmB('especialidade', { nome: 'X', ordem: 1 }),
    alterarOutraArea: `UPDATE whoo.especialidade SET nome = 'x' WHERE area_id = '${B}'`,
  },
  {
    tabela: 'perfil',
    inserirNaOutraArea: () => inserirEmB('perfil', { pessoa_id: pessoaB.id })(),
    alterarOutraArea: `UPDATE whoo.perfil SET anos_ti = 1 WHERE area_id = '${B}'`,
  },
  {
    tabela: 'perfil_especialidade',
    inserirNaOutraArea: () =>
      inserirEmB('perfil_especialidade', { pessoa_id: pessoaB.id, especialidade_id: r(), anos: 1 })(),
    apagarOutraArea: `DELETE FROM whoo.perfil_especialidade WHERE area_id = '${B}'`,
  },
  {
    tabela: 'perfil_funcao_anterior',
    inserirNaOutraArea: () =>
      inserirEmB('perfil_funcao_anterior', { pessoa_id: pessoaB.id, funcao_id: r() })(),
    apagarOutraArea: `DELETE FROM whoo.perfil_funcao_anterior WHERE area_id = '${B}'`,
  },
  {
    tabela: 'avaliacao',
    inserirNaOutraArea: () =>
      inserirEmB('avaliacao', {
        pessoa_id: pessoaB.id,
        competencia_id: r(),
        tipo: 'declaracao',
        fonte: 'autoavaliacao',
        nivel: 3,
        autor_tipo: 'sistema',
      })(),
  },
  {
    tabela: 'revisao_area',
    inserirNaOutraArea: () =>
      inserirEmB('revisao_area', {
        pessoa_id: pessoaB.id,
        area_competencia_id: r(),
        autor_tipo: 'sistema',
      })(),
  },
  {
    tabela: 'rascunho',
    inserirNaOutraArea: () =>
      inserirEmB('rascunho', { pessoa_id: pessoaB.id, area_competencia_id: r(), respostas: '[]' })(),
    alterarOutraArea: `UPDATE whoo.rascunho SET filtro = true WHERE area_id = '${B}'`,
    apagarOutraArea: `DELETE FROM whoo.rascunho WHERE area_id = '${B}'`,
  },
);

// Fase 3: disponibilidade.
CASOS.push({
  tabela: 'disponibilidade',
  inserirNaOutraArea: () =>
    inserirEmB('disponibilidade', {
      pessoa_id: pessoaB.id,
      estado: 'disponivel',
      atualizada_por: pessoaB.id,
    })(),
  alterarOutraArea: `UPDATE whoo.disponibilidade SET nota = 'x' WHERE area_id = '${B}'`,
});

// Fase 4: pedidos, perfil pretendido, atribuições e histórico.
CASOS.push(
  {
    tabela: 'pedido',
    inserirNaOutraArea: () =>
      inserirEmB('pedido', {
        cliente: 'X',
        quantidade: 1,
        data_inicio: '2027-01-01',
        duracao_meses: 1,
        requisitante_id: pessoaB.id,
      })(),
    alterarOutraArea: `UPDATE whoo.pedido SET cliente = 'x' WHERE area_id = '${B}'`,
  },
  {
    tabela: 'pedido_competencia',
    inserirNaOutraArea: inserirEmB('pedido_competencia', {
      pedido_id: r(),
      condicao: 0,
      competencia_id: r(),
      nivel_minimo: 1,
    }),
  },
  {
    tabela: 'atribuicao',
    inserirNaOutraArea: () =>
      inserirEmB('atribuicao', { pedido_id: r(), pessoa_id: pessoaB.id, proposta_por: pessoaB.id })(),
    alterarOutraArea: `UPDATE whoo.atribuicao SET estado = 'aceite' WHERE area_id = '${B}'`,
  },
  {
    tabela: 'pedido_evento',
    inserirNaOutraArea: () =>
      inserirEmB('pedido_evento', { pedido_id: r(), tipo: 'criado', autor_pessoa_id: pessoaB.id })(),
  },
);

// Fase 5: notificações.
CASOS.push({
  tabela: 'notificacao',
  inserirNaOutraArea: () =>
    inserirEmB('notificacao', {
      tipo: 'lembrete_trimestral',
      destinatario_id: pessoaB.id,
      referencia: 'x',
      assunto: 'x',
      texto: 'x',
    })(),
  alterarOutraArea: `UPDATE whoo.notificacao SET estado = 'falhou' WHERE area_id = '${B}'`,
});

// Fase 6: certificações, propostas, interesses, funções futuras e idiomas.
CASOS.push(
  {
    tabela: 'certificacao',
    inserirNaOutraArea: () =>
      inserirEmB('certificacao', { pessoa_id: pessoaB.id, tipo: 'interesse', designacao: 'X' })(),
    alterarOutraArea: `UPDATE whoo.certificacao SET entidade = 'x' WHERE area_id = '${B}'`,
    apagarOutraArea: `DELETE FROM whoo.certificacao WHERE area_id = '${B}'`,
  },
  {
    tabela: 'proposta_competencia',
    inserirNaOutraArea: () =>
      inserirEmB('proposta_competencia', {
        pessoa_id: pessoaB.id,
        campo: 'outras_ferramentas',
        texto: 'X',
        texto_normalizado: 'x',
      })(),
    alterarOutraArea: `UPDATE whoo.proposta_competencia SET texto = 'y' WHERE area_id = '${B}'`,
  },
  {
    tabela: 'interesse',
    inserirNaOutraArea: () =>
      inserirEmB('interesse', { pessoa_id: pessoaB.id, area_competencia_id: r(), pode_partilhar: true })(),
    alterarOutraArea: `UPDATE whoo.interesse SET prioritario = false WHERE area_id = '${B}'`,
    apagarOutraArea: `DELETE FROM whoo.interesse WHERE area_id = '${B}'`,
  },
  {
    tabela: 'perfil_funcao_futura',
    inserirNaOutraArea: () => inserirEmB('perfil_funcao_futura', { pessoa_id: pessoaB.id, funcao_id: r() })(),
    apagarOutraArea: `DELETE FROM whoo.perfil_funcao_futura WHERE area_id = '${B}'`,
  },
  {
    tabela: 'perfil_idioma',
    inserirNaOutraArea: () =>
      inserirEmB('perfil_idioma', { pessoa_id: pessoaB.id, competencia_id: r(), materna: true })(),
    alterarOutraArea: `UPDATE whoo.perfil_idioma SET uso_profissional = true WHERE area_id = '${B}'`,
    apagarOutraArea: `DELETE FROM whoo.perfil_idioma WHERE area_id = '${B}'`,
  },
);

/** Uma caracterização, uma avaliação, uma revisão, um rascunho e uma disponibilidade em cada área. */
async function dadosDaFase2(area: string, pessoaId: string) {
  const um = async (sql: string) => (await comoApi<{ id: string }>(area, sql)).rows[0]!.id;
  const funcaoId = await um('SELECT id FROM whoo.funcao LIMIT 1');
  const especialidadeId = await um('SELECT id FROM whoo.especialidade LIMIT 1');
  const competenciaId = await um(
    `SELECT c.id FROM whoo.competencia c JOIN whoo.escala e ON e.id = c.escala_id WHERE e.tipo = 'nivel' LIMIT 1`,
  );
  const areaCompetenciaId = await um('SELECT id FROM whoo.area_competencia LIMIT 1');
  const sqls: [string, unknown[]][] = [
    ['INSERT INTO whoo.perfil (area_id, pessoa_id, anos_ti) VALUES ($1, $2, 5)', [area, pessoaId]],
    [
      'INSERT INTO whoo.perfil_especialidade (area_id, pessoa_id, especialidade_id, anos) VALUES ($1, $2, $3, 2)',
      [area, pessoaId, especialidadeId],
    ],
    [
      'INSERT INTO whoo.perfil_funcao_anterior (area_id, pessoa_id, funcao_id) VALUES ($1, $2, $3)',
      [area, pessoaId, funcaoId],
    ],
    [
      `INSERT INTO whoo.avaliacao (area_id, pessoa_id, competencia_id, tipo, fonte, nivel, autor_tipo, autor_pessoa_id)
       VALUES ($1, $2, $3, 'declaracao', 'autoavaliacao', 3, 'pessoa', $2)`,
      [area, pessoaId, competenciaId],
    ],
    [
      `INSERT INTO whoo.revisao_area (area_id, pessoa_id, area_competencia_id, filtro, autor_tipo, autor_pessoa_id)
       VALUES ($1, $2, $3, true, 'pessoa', $2)`,
      [area, pessoaId, areaCompetenciaId],
    ],
    [
      `INSERT INTO whoo.rascunho (area_id, pessoa_id, area_competencia_id, respostas) VALUES ($1, $2, $3, '[]')`,
      [area, pessoaId, areaCompetenciaId],
    ],
  ];
  sqls.push([
    `INSERT INTO whoo.disponibilidade (area_id, pessoa_id, estado, atualizada_por) VALUES ($1, $2, 'disponivel', $2)`,
    [area, pessoaId],
  ]);
  for (const [sql, params] of sqls) await comoApi(area, sql, params);

  // Fase 4: um pedido com uma competência, um candidato e um evento.
  const pedidoId = (
    await comoApi<{ id: string }>(
      area,
      `INSERT INTO whoo.pedido (area_id, cliente, quantidade, data_inicio, duracao_meses, requisitante_id)
       VALUES ($1, 'Cliente fictício', 1, '2027-01-01', 3, $2) RETURNING id`,
      [area, pessoaId],
    )
  ).rows[0]!.id;
  await comoApi(
    area,
    `INSERT INTO whoo.pedido_competencia (area_id, pedido_id, condicao, competencia_id, nivel_minimo) VALUES ($1, $2, 0, $3, 2)`,
    [area, pedidoId, competenciaId],
  );
  await comoApi(
    area,
    `INSERT INTO whoo.atribuicao (area_id, pedido_id, pessoa_id, proposta_por) VALUES ($1, $2, $3, $3)`,
    [area, pedidoId, pessoaId],
  );
  await comoApi(
    area,
    `INSERT INTO whoo.pedido_evento (area_id, pedido_id, tipo, autor_pessoa_id) VALUES ($1, $2, 'criado', $3)`,
    [area, pedidoId, pessoaId],
  );
  await comoApi(
    area,
    `INSERT INTO whoo.notificacao (area_id, tipo, destinatario_id, referencia, assunto, texto)
     VALUES ($1, 'lembrete_trimestral', $2, '2027-T1', 'Assunto', 'Texto')`,
    [area, pessoaId],
  );

  // Fase 6: uma certificação, uma proposta, um interesse, uma função futura e um idioma.
  const idiomaId = (
    await comoApi<{ id: string }>(
      area,
      `SELECT c.id FROM whoo.competencia c JOIN whoo.escala e ON e.id = c.escala_id WHERE e.tipo = 'cefr' LIMIT 1`,
    )
  ).rows[0]!.id;
  const fase6: [string, unknown[]][] = [
    [
      `INSERT INTO whoo.certificacao (area_id, pessoa_id, tipo, designacao, validade) VALUES ($1, $2, 'obtida', 'Cert fictícia', '2027-06-30')`,
      [area, pessoaId],
    ],
    [
      `INSERT INTO whoo.proposta_competencia (area_id, pessoa_id, area_competencia_id, campo, texto, texto_normalizado)
       VALUES ($1, $2, $3, 'outras_ferramentas', 'Ferramenta X', 'ferramenta x')`,
      [area, pessoaId, areaCompetenciaId],
    ],
    [
      `INSERT INTO whoo.interesse (area_id, pessoa_id, area_competencia_id, quer_desenvolver, prioritario) VALUES ($1, $2, $3, true, true)`,
      [area, pessoaId, areaCompetenciaId],
    ],
    [
      'INSERT INTO whoo.perfil_funcao_futura (area_id, pessoa_id, funcao_id) VALUES ($1, $2, $3)',
      [area, pessoaId, funcaoId],
    ],
    [
      'INSERT INTO whoo.perfil_idioma (area_id, pessoa_id, competencia_id, materna) VALUES ($1, $2, $3, true)',
      [area, pessoaId, idiomaId],
    ],
  ];
  for (const [sql, params] of fase6) await comoApi(area, sql, params);
}

beforeAll(async () => {
  amb = await criarAmbiente();
  await abrirSessao(amb.pool, OID.colaborador, 'simulado', null);
  await abrirSessao(amb.pool, OID.colaboradorB, 'simulado', null);
  pessoaB = (
    await comoApi<{ id: string }>(B, 'SELECT id FROM whoo.pessoa WHERE entra_oid = $1', [OID.colaboradorB])
  ).rows[0]!;
  const pessoaA = (
    await comoApi<{ id: string }>(A, 'SELECT id FROM whoo.pessoa WHERE entra_oid = $1', [OID.colaborador])
  ).rows[0]!;
  await dadosDaFase2(A, pessoaA.id);
  await dadosDaFase2(B, pessoaB.id);
  clienteDono = new pg.Client({ connectionString: amb.base.urlMigrador });
  await clienteDono.connect();
});

afterAll(async () => {
  await clienteDono?.end();
  await amb?.fechar();
});

describe('isolamento entre áreas (RLS)', () => {
  it('todas as tabelas com area_id têm RLS ativo e forçado e estão neste teste', async () => {
    const r = await clienteDono.query<{ tabela: string; rls: boolean; forcado: boolean }>(`
      SELECT c.relname AS tabela, c.relrowsecurity AS rls, c.relforcerowsecurity AS forcado
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = 'area_id' AND NOT a.attisdropped
      WHERE n.nspname = 'whoo' AND c.relkind IN ('r', 'p')
      ORDER BY 1`);
    expect(r.rows.length).toBeGreaterThan(0);
    for (const t of r.rows) {
      expect(t.rls, `${t.tabela}: RLS desligado`).toBe(true);
      expect(t.forcado, `${t.tabela}: RLS não forçado`).toBe(true);
    }
    expect(r.rows.map((t) => t.tabela).sort()).toEqual(CASOS.map((c) => c.tabela).sort());
  });

  for (const caso of CASOS) {
    describe(caso.tabela, () => {
      it('na área A só se veem linhas da A; na B só da B', async () => {
        const deA = await idsDe(A, caso.tabela);
        const deB = await idsDe(B, caso.tabela);
        expect(deA.length).toBeGreaterThan(0);
        expect(deB.length).toBeGreaterThan(0);
        expect(new Set(deA)).toEqual(new Set([A]));
        expect(new Set(deB)).toEqual(new Set([B]));
      });

      it('sem área definida não se vê nada', async () => {
        const r = await comoApi(null, `SELECT count(*)::int AS n FROM whoo.${caso.tabela}`);
        expect(r.rows[0]).toEqual({ n: 0 });
      });

      if (caso.inserirNaOutraArea) {
        it('não se escreve na área B estando na área A', async () => {
          await expect(caso.inserirNaOutraArea!()).rejects.toMatchObject({ code: '42501' });
        });
      }

      if (caso.alterarOutraArea) {
        it('um UPDATE na área A não toca nas linhas da B', async () => {
          const r = await comoApi(A, caso.alterarOutraArea!);
          expect(r.rowCount).toBe(0);
        });
      }

      if (caso.apagarOutraArea) {
        it('um DELETE na área A não apaga linhas da B', async () => {
          const antes = (await idsDe(B, caso.tabela)).length;
          await comoApi(A, caso.apagarOutraArea!).catch((e: { code?: string }) => {
            expect(e.code).toBe('42501');
          });
          expect((await idsDe(B, caso.tabela)).length).toBe(antes);
        });
      }

      it('mudar uma linha da A para a área B é recusado', async () => {
        // Recusado pelo WITH CHECK do RLS ou, onde a API não tem UPDATE, por falta de privilégio.
        await expect(comoApi(A, `UPDATE whoo.${caso.tabela} SET area_id = '${B}'`)).rejects.toMatchObject({
          code: '42501',
        });
      });
    });
  }

  it('o dono das tabelas também está sujeito ao RLS (FORCE)', async () => {
    const r = await clienteDono.query('SET ROLE whoo_owner; SELECT count(*)::int AS n FROM whoo.pessoa');
    const resultados = r as unknown as pg.QueryResult[];
    expect(resultados[1]!.rows[0]).toEqual({ n: 0 });
    await clienteDono.query('RESET ROLE');
  });
});
