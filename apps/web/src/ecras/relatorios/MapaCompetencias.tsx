import {
  caminhosExportacao,
  ErroApi,
  NIVEIS_CEFR,
  type AreaMapa,
  type Funcao,
  type LinhaMapa,
  type MapaCompetencias as Mapa,
} from '@whoo/contracts';
import { useEffect, useState } from 'react';
import { api } from '../../api.ts';
import { Exportar } from '../../componentes/Exportar.tsx';

const NIVEIS = ['0', '1', '2', '3', '4'];

/** Uma área tem competências na escala 0 a 4, em CEFR (idiomas), ou ambas: uma tabela para cada. */
function TabelaArea({
  area,
  nivelMinimo,
  soLacunas,
}: {
  area: AreaMapa;
  nivelMinimo: number;
  soLacunas: boolean;
}) {
  const escalas: { cefr: boolean; linhas: LinhaMapa[] }[] = [
    {
      cefr: false,
      linhas: area.competencias.filter((c) => c.tipoEscala === 'nivel' && (!soLacunas || c.lacuna)),
    },
    { cefr: true, linhas: soLacunas ? [] : area.competencias.filter((c) => c.tipoEscala === 'cefr') },
  ].filter((e) => e.linhas.length > 0);
  if (!escalas.length) return <p className="sub">Sem lacunas nesta área.</p>;

  return (
    <>
      {escalas.map(({ cefr, linhas }) => {
        const valores = cefr ? NIVEIS_CEFR : NIVEIS;
        return (
          <div
            key={String(cefr)}
            className="table-wrap"
            role="region"
            aria-label={`${area.nome}${cefr ? ' (idiomas)' : ''} (desliza para o lado)`}
            // Uma região que desliza tem de receber foco pelo teclado (axe: scrollable-region-focusable).
            // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
            tabIndex={0}
          >
            <table className="table tabela-cartoes tabela-mapa">
              <caption className="sr-only">
                {area.nome}: quantas pessoas têm cada {cefr ? 'nível CEFR' : 'nível'}
              </caption>
              <thead>
                <tr>
                  <th scope="col">Competência</th>
                  {valores.map((v) => (
                    <th key={v} scope="col" className="num">
                      {cefr ? v : `Nível ${v}`}
                    </th>
                  ))}
                  <th scope="col" className="num">
                    N/A
                  </th>
                  <th scope="col" className="num">
                    Sem resposta
                  </th>
                  {!cefr && (
                    <>
                      <th scope="col" className="num">
                        {nivelMinimo} ou mais
                      </th>
                      <th scope="col">Situação</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody>
                {linhas.map((c) => (
                  <tr key={c.competenciaId}>
                    <th scope="row">
                      {c.nome}
                      {c.numeroAreas > 1 && (
                        <div className="sub">Em {c.numeroAreas} áreas; conta uma vez</div>
                      )}
                    </th>
                    {c.distribuicao.map((n, i) => (
                      <td key={i} className="num" data-rotulo={cefr ? valores[i] : `Nível ${valores[i]}`}>
                        {n}
                      </td>
                    ))}
                    <td className="num" data-rotulo="N/A">
                      {c.na}
                    </td>
                    <td className="num" data-rotulo="Sem resposta">
                      {c.semResposta}
                    </td>
                    {!cefr && (
                      <>
                        <td className="num" data-rotulo={`${nivelMinimo} ou mais`}>
                          {c.comNivelMinimo}
                        </td>
                        <td data-rotulo="Situação">
                          {c.lacuna ? (
                            <span className="tag tag-warn">Lacuna</span>
                          ) : (
                            <span className="tag">Coberta</span>
                          )}
                        </td>
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      })}
    </>
  );
}

/** RF20 e D-46: o mapa agregado de competências e lacunas, por área e por função. */
export function MapaCompetencias() {
  const [funcoes, setFuncoes] = useState<Funcao[]>([]);
  const [funcaoId, setFuncaoId] = useState('');
  const [nivelMinimo, setNivelMinimo] = useState(3);
  const [minimoTexto, setMinimoTexto] = useState('2');
  const [soLacunas, setSoLacunas] = useState(false);
  const [mapa, setMapa] = useState<Mapa | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  const minimoValido =
    /^\d{1,3}$/.test(minimoTexto) && Number(minimoTexto) >= 1 && Number(minimoTexto) <= 100;
  const minimoPessoas = minimoValido ? Number(minimoTexto) : 2;
  const filtro = { funcaoId: funcaoId || null, nivelMinimo, minimoPessoas };

  useEffect(() => {
    api
      .catalogo()
      .then((c) => setFuncoes(c.funcoes.filter((f) => f.podeSerAtual && f.estado === 'ativa')))
      .catch(() => setFuncoes([]));
  }, []);

  useEffect(() => {
    if (!minimoValido) return;
    let atual = true;
    api
      .mapaCompetencias({ funcaoId: funcaoId || null, nivelMinimo, minimoPessoas })
      .then((m) => {
        if (!atual) return;
        setMapa(m);
        setErro(null);
      })
      .catch((e: unknown) => {
        if (atual) setErro(e instanceof ErroApi ? e.message : 'Não foi possível carregar o mapa.');
      });
    return () => {
      atual = false;
    };
  }, [funcaoId, nivelMinimo, minimoPessoas, minimoValido]);

  const nomeFuncao = funcoes.find((f) => f.id === funcaoId)?.nome;

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Mapa de competências</h1>
          <p>
            {mapa?.ambito === 'equipa' ? 'A tua equipa.' : 'Toda a área.'} Quantas pessoas têm cada nível e
            onde faltam pessoas, para planear formação e certificação.
          </p>
        </div>
        <Exportar
          rotulo="Exportar mapa de competências"
          caminho={(f) => caminhosExportacao.mapa(f, filtro)}
        />
      </div>

      <div className="callout-md warn">
        <p>
          <strong>Não serve para avaliação de desempenho.</strong> O mapa só mostra contagens, sem nomes. N/A
          e sem resposta ficam à parte e nunca contam como 0.
        </p>
      </div>

      <section aria-label="Filtros" className="toolbar">
        <label className="filter">
          Função atual
          <select value={funcaoId} onChange={(e) => setFuncaoId(e.target.value)}>
            <option value="">Todas</option>
            {funcoes.map((f) => (
              <option key={f.id} value={f.id}>
                {f.nome}
              </option>
            ))}
          </select>
        </label>
        <label className="filter">
          Nível mínimo
          <select value={nivelMinimo} onChange={(e) => setNivelMinimo(Number(e.target.value))}>
            {[1, 2, 3, 4].map((n) => (
              <option key={n} value={n}>
                {n} ou mais
              </option>
            ))}
          </select>
        </label>
        <label className="filter">
          Mínimo de pessoas
          <input
            type="text"
            inputMode="numeric"
            value={minimoTexto}
            aria-invalid={!minimoValido}
            aria-describedby={minimoValido ? undefined : 'erro-minimo'}
            onChange={(e) => setMinimoTexto(e.target.value)}
          />
        </label>
        <label className="check-inline check-quebra toolbar-end">
          <input type="checkbox" checked={soLacunas} onChange={(e) => setSoLacunas(e.target.checked)} />
          Só lacunas
        </label>
      </section>
      {!minimoValido && (
        <p className="error" id="erro-minimo" role="alert">
          Indica um número de pessoas entre 1 e 100.
        </p>
      )}

      {erro && (
        <p className="error" role="alert">
          {erro}
        </p>
      )}
      {!mapa && !erro && <p className="sub">A carregar…</p>}

      {mapa && (
        <>
          <ul className="stats" aria-label="Resumo">
            <li className="stat">
              <span className="stat-value">{mapa.pessoas}</span>
              <span className="stat-label">Pessoas{nomeFuncao ? ` (${nomeFuncao})` : ''}</span>
            </li>
            <li className="stat">
              <span className="stat-value">{mapa.respondentes}</span>
              <span className="stat-label">Responderam a alguma competência</span>
            </li>
            <li className="stat">
              <span className="stat-value">{mapa.competencias}</span>
              <span className="stat-label">Competências (escala 0 a 4, cada uma uma vez)</span>
            </li>
            <li className="stat">
              <span className="stat-value">{mapa.lacunas}</span>
              <span className="stat-label">
                Lacunas: menos de {mapa.minimoPessoas} {mapa.minimoPessoas === 1 ? 'pessoa' : 'pessoas'} com
                nível {mapa.nivelMinimo} ou mais
              </span>
            </li>
          </ul>

          <h2 className="section-title">Por área</h2>
          <div className="mapa-areas">
            {mapa.areas.map((a) => (
              <details key={a.areaCompetenciaId} className="mapa-area">
                <summary>
                  <span className="mapa-area-nome">{a.nome}</span>
                  <span className="sub">
                    {a.competencias.every((c) => c.tipoEscala === 'cefr')
                      ? 'Escala CEFR: não entra nas lacunas'
                      : `${a.lacunas === 0 ? 'Sem lacunas' : a.lacunas === 1 ? '1 lacuna' : `${a.lacunas} lacunas`} · ${a.pessoasComNivelMinimo} ${a.pessoasComNivelMinimo === 1 ? 'pessoa' : 'pessoas'} com nível ${mapa.nivelMinimo} ou mais`}
                  </span>
                </summary>
                <TabelaArea area={a} nivelMinimo={mapa.nivelMinimo} soLacunas={soLacunas} />
              </details>
            ))}
          </div>

          <h2 className="section-title">Por função</h2>
          {mapa.porFuncao.length === 0 ? (
            <div className="empty-state">
              <strong>Ninguém para mostrar</strong>
              Não há pessoas no âmbito.
            </div>
          ) : (
            <div
              className="table-wrap"
              role="region"
              aria-label="Por função (desliza para o lado)"
              // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
              tabIndex={0}
            >
              <table className="table tabela-cartoes">
                <caption className="sr-only">Pessoas, respostas e lacunas por função atual</caption>
                <thead>
                  <tr>
                    <th scope="col">Função atual</th>
                    <th scope="col" className="num">
                      Pessoas
                    </th>
                    <th scope="col" className="num">
                      Responderam
                    </th>
                    <th scope="col" className="num">
                      Lacunas
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {mapa.porFuncao.map((f) => (
                    <tr key={f.funcaoId ?? 'sem'}>
                      <td>{f.nome}</td>
                      <td className="num" data-rotulo="Pessoas">
                        {f.pessoas}
                      </td>
                      <td className="num" data-rotulo="Responderam">
                        {f.respondentes}
                      </td>
                      <td className="num" data-rotulo="Lacunas">
                        {f.lacunas}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="sub">
            Uma lacuna é uma competência com menos de {mapa.minimoPessoas}{' '}
            {mapa.minimoPessoas === 1 ? 'pessoa' : 'pessoas'} com nível {mapa.nivelMinimo} ou mais. Os idiomas
            usam a escala CEFR e não entram nas lacunas. Os níveis contam pela última declaração ou
            confirmação.
          </p>
        </>
      )}
    </div>
  );
}
