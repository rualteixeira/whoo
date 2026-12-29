// RF03 e D-49: carga inicial das exportações do Forms (F01 a F05).
//
//   pnpm --filter @whoo/api carga:inicial -- --pasta <pasta fora do repositório> --area QMDA [--aplicar] [--datas mdy]
//
// Sem --aplicar é um ensaio: faz tudo e desfaz no fim. O relatório fica na mesma pasta, sem
// emails, nomes nem níveis; na consola só aparecem contagens.
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { criarPool } from '../bd/contexto.ts';
import { lerTabela } from '../ficheiros/tabela.ts';
import { relatorioCarga, verificarPasta, carregarPasta } from '../modulos/avaliacoes/carga-pasta.ts';
import { listarAreas } from '../modulos/pessoas/servico.ts';

const { values } = parseArgs({
  options: {
    pasta: { type: 'string' },
    area: { type: 'string' },
    aplicar: { type: 'boolean', default: false },
    datas: { type: 'string', default: 'dmy' },
  },
});
if (!values.pasta || !values.area) throw new Error('Indica --pasta e --area.');
if (values.datas !== 'dmy' && values.datas !== 'mdy') throw new Error('--datas é dmy ou mdy.');
const urlApi = process.env['DATABASE_URL'];
if (!urlApi) throw new Error('Falta DATABASE_URL.');

const raiz = path.resolve(import.meta.dirname, '../../../..');
const pasta = await verificarPasta(values.pasta, raiz);

const pool = criarPool(urlApi);
try {
  const area = (await listarAreas(pool)).find((a) => a.codigo === values.area);
  if (!area) throw new Error('Essa área não existe.');
  const r = await carregarPasta(pool, area.id, {
    aplicar: values.aplicar,
    datas: values.datas,
    ler: async (nome) => lerTabela(nome, await readFile(path.join(pasta, nome))),
    listar: () => readdir(pasta),
  });
  const nome = `relatorio-carga-${new Date().toISOString().replace(/[:.]/g, '-')}.md`;
  await writeFile(path.join(pasta, nome), relatorioCarga(r), 'utf8');
  console.log(
    `${r.resultado.aplicada ? 'Carga aplicada' : 'Ensaio (nada foi gravado)'}: ${r.ficheiros.length} ficheiros, ` +
      `${r.resultado.respostasLidas} respostas, ${r.resultado.pessoas} pessoas, ${r.resultado.avaliacoes} avaliações, ` +
      `${r.resultado.jaExistiam} já existiam, ${r.resultado.rejeicoes.length} problemas. Relatório: ${nome}`,
  );
} finally {
  await pool.end();
}
