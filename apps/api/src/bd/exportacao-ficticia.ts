// Exportações FICTÍCIAS no formato do Forms, para ensaiar a carga inicial (RF03, D-49).
// Nunca usar com dados reais. Os casos difíceis estão lá de propósito: N/A, 0, em branco,
// "Não" no filtro, email desconhecido, valor inválido, linha sem data, resposta repetida e uma
// coluna que não é do catálogo.
import type { AreaDaCarga } from '../modulos/avaliacoes/carga.ts';
import { ORGANIZACAO_FICTICIA } from '../modulos/pessoas/dados-ficticios.ts';
import { paraCsv, paraXlsx, type Celula } from '../modulos/relatorios/folha.ts';

const NIVEIS = ['', '0', '1', '2', '3', '4', 'N/A'];
const CEFR = ['', 'A2', 'B1', 'B2', 'C1', 'C2'];
const DIA = 86_400_000;

/** Número de série do Excel, como o Forms exporta as horas. */
const serie = (d: Date) => Math.round((d.getTime() / DIA + 25569) * 100000) / 100000;
/** "15/10/2026 10:30:00", como num CSV aberto e guardado no Excel em português. */
const textoPt = (d: Date) =>
  `${d.getUTCDate()}/${d.getUTCMonth() + 1}/${d.getUTCFullYear()} ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}:00`;

/** Um número pseudo-aleatório estável, para o ficheiro ser sempre o mesmo. */
const escolha = (n: number, i: number, k: number) => ((n * 7919 + i * 104729 + k * 31) % 997) % k;

export interface FicheiroFicticio {
  nome: string;
  conteudo: Buffer;
}

export function exportacaoFicticia(areas: readonly AreaDaCarga[], agora = new Date()): FicheiroFicticio[] {
  const pessoas = ORGANIZACAO_FICTICIA.filter((p) => {
    const n = Number(p.entraOid.slice(-12));
    return n >= 8 && n <= 21;
  });
  const formularios = [...new Set(areas.map((a) => a.formulario).filter((f): f is string => !!f))].sort();
  const r: FicheiroFicticio[] = [];

  for (const [k, formulario] of formularios.entries()) {
    const doForm = areas.filter((a) => a.formulario === formulario);
    const cabecalho: string[] = ['ID', 'Hora de início', 'Hora de conclusão', 'E-mail', 'Nome'];
    const colunas: { area: AreaDaCarga; competencia: AreaDaCarga['competencias'][number] | null }[] = [];
    for (const a of doForm) {
      if (a.temFiltro) {
        cabecalho.push(`Tens experiência em ${a.nome}?`);
        colunas.push({ area: a, competencia: null });
      }
      for (const c of a.competencias) {
        cabecalho.push(`${a.nome}.${c.nome}`);
        colunas.push({ area: a, competencia: c });
      }
    }
    cabecalho.push('Comentários adicionais');
    const unicas = [...new Set(colunas.flatMap((c) => (c.competencia ? [c.competencia.id] : [])))];
    const csv = formulario === 'F05';
    const hora = (d: Date): Celula => (csv ? textoPt(d) : serie(d));

    const linhas: Celula[][] = [];
    const linha = (
      id: number,
      email: string,
      nome: string,
      quando: Date | null,
      valor: (j: number) => string,
    ) => {
      linhas.push([
        id,
        quando ? hora(new Date(quando.getTime() - 15 * 60_000)) : null,
        quando ? hora(quando) : null,
        email,
        nome,
        ...colunas.map((_, j) => valor(j) || null),
        null,
      ]);
    };

    for (const [i, p] of pessoas.entries()) {
      const n = Number(p.entraOid.slice(-12));
      // Respostas entre 2 e 7 meses atrás: algumas já precisam de revisão (RF17).
      const quando = new Date(agora.getTime() - (60 + escolha(n, k, 150)) * DIA);
      // O Pedro diz "Não" à primeira área com filtro: todos os itens dela contam como 0 (regra 5).
      const areaNao = n === 11 ? doForm.find((a) => a.temFiltro) : undefined;
      linha(i + 1, p.email!, p.nome, quando, (j) => {
        const { area, competencia } = colunas[j]!;
        if (!competencia) return areaNao === area ? 'Não' : 'Sim';
        if (areaNao?.competencias.some((c) => c.id === competencia.id)) return '';
        // O valor depende da competência, não da coluna: a mesma competência em duas áreas (RF26)
        // tem a mesma resposta nas duas.
        const k = unicas.indexOf(competencia.id);
        if (competencia.tipoEscala === 'cefr') return CEFR[escolha(n, k, CEFR.length)]!;
        return NIVEIS[escolha(n, k, NIVEIS.length)]!;
      });
    }
    if (k === 0) {
      // Casos difíceis, só no primeiro formulário.
      const base = new Date(agora.getTime() - 90 * DIA);
      const primeira = colunas.findIndex((c) => c.competencia?.tipoEscala === 'nivel');
      linha(900, 'desconhecido.exemplo@exemplo.invalid', 'Desconhecido Exemplo', base, (j) =>
        j === primeira ? '3' : '',
      );
      linha(901, pessoas[1]!.email!, pessoas[1]!.nome, null, (j) => (j === primeira ? '2' : ''));
      linha(902, pessoas[2]!.email!, pessoas[2]!.nome, new Date(agora.getTime() - 10 * DIA), (j) =>
        j === primeira ? '5' : j === primeira + 1 ? '4' : '',
      );
    }
    const tabela = { nome: 'Form1', colunas: cabecalho, linhas };
    r.push(
      csv
        ? { nome: `${formulario} - exportação fictícia.csv`, conteudo: paraCsv(tabela) }
        : { nome: `${formulario} - exportação fictícia.xlsx`, conteudo: paraXlsx(tabela) },
    );
  }
  return r;
}
