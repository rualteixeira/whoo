import {
  caminhosExportacao,
  ErroApi,
  NOMES_ESTADO_PEDIDO,
  type EstadoPedido,
  type IndicadoresPedidos as Indicadores,
} from '@whoo/contracts';
import { useEffect, useState } from 'react';
import { api } from '../../api.ts';
import { Exportar } from '../../componentes/Exportar.tsx';

const ESTADOS: EstadoPedido[] = ['aberto', 'em_avaliacao', 'satisfeito', 'fechado_sem_satisfacao'];

const percentagem = (x: number) =>
  new Intl.NumberFormat('pt-PT', { style: 'percent', maximumFractionDigits: 0 }).format(x);
const numero = (x: number) => new Intl.NumberFormat('pt-PT', { maximumFractionDigits: 1 }).format(x);
const dias = (x: number) => (x < 1 ? 'menos de 1 dia' : `${numero(x)} ${x === 1 ? 'dia' : 'dias'}`);
const nomeMes = (mes: string) => {
  const t = new Intl.DateTimeFormat('pt-PT', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${mes}-01T12:00:00Z`),
  );
  return t.charAt(0).toUpperCase() + t.slice(1);
};

/** RF21 e D-47: tempo até satisfazer e taxa de satisfação dos pedidos criados no período. */
export function IndicadoresPedidos() {
  const [desde, setDesde] = useState('');
  const [ate, setAte] = useState('');
  const [r, setR] = useState<Indicadores | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  const datasValidas = !desde || !ate || desde <= ate;
  const filtro = { desde: desde || null, ate: ate || null };

  useEffect(() => {
    if (!datasValidas) return;
    let atual = true;
    api
      .indicadoresPedidos({ desde: desde || null, ate: ate || null })
      .then((x) => {
        if (!atual) return;
        setR(x);
        setErro(null);
      })
      .catch((e: unknown) => {
        if (atual) setErro(e instanceof ErroApi ? e.message : 'Não foi possível carregar os indicadores.');
      });
    return () => {
      atual = false;
    };
  }, [desde, ate, datasValidas]);

  const fechados = r ? r.porEstado.satisfeito + r.porEstado.fechado_sem_satisfacao : 0;

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Indicadores de pedidos</h1>
          <p>Quanto tempo demora a satisfazer um pedido e quantos ficam satisfeitos.</p>
        </div>
        <Exportar
          rotulo="Exportar pedidos do período"
          caminho={(f) => caminhosExportacao.pedidos(f, filtro)}
        />
      </div>

      <section aria-label="Período" className="toolbar">
        <label className="filter">
          Criados a partir de
          <input
            type="date"
            value={desde}
            max={ate || undefined}
            onChange={(e) => setDesde(e.target.value)}
          />
        </label>
        <label className="filter">
          Criados até
          <input
            type="date"
            value={ate}
            min={desde || undefined}
            aria-invalid={!datasValidas}
            onChange={(e) => setAte(e.target.value)}
          />
        </label>
        {(desde || ate) && (
          <div className="toolbar-end">
            <button
              type="button"
              className="btn btn-small"
              onClick={() => {
                setDesde('');
                setAte('');
              }}
            >
              Todo o período
            </button>
          </div>
        )}
      </section>
      {!datasValidas && (
        <p className="error" role="alert">
          A data inicial tem de ser anterior à final.
        </p>
      )}

      {erro && (
        <p className="error" role="alert">
          {erro}
        </p>
      )}
      {!r && !erro && <p className="sub">A carregar…</p>}

      {r && (
        <>
          <ul className="stats" aria-label="Resumo">
            <li className="stat">
              <span className="stat-value">{r.total}</span>
              <span className="stat-label">Pedidos criados no período</span>
            </li>
            <li className="stat">
              <span className="stat-value">
                {r.taxaSatisfacao === null ? '—' : percentagem(r.taxaSatisfacao)}
              </span>
              <span className="stat-label">
                Taxa de satisfação
                {fechados > 0 && ` (${r.porEstado.satisfeito} de ${fechados} fechados)`}
              </span>
            </li>
            <li className="stat">
              <span className="stat-value">
                {r.diasAteSatisfazer ? dias(r.diasAteSatisfazer.mediana) : '—'}
              </span>
              <span className="stat-label">
                Tempo até satisfazer (mediana)
                {r.diasAteSatisfazer &&
                  `; média ${dias(r.diasAteSatisfazer.media)}, de ${dias(r.diasAteSatisfazer.minimo)} a ${dias(r.diasAteSatisfazer.maximo)}`}
              </span>
            </li>
            <li className="stat">
              <span className="stat-value">{r.porEstado.aberto + r.porEstado.em_avaliacao}</span>
              <span className="stat-label">Ainda em curso (abertos ou em avaliação)</span>
            </li>
          </ul>

          {r.total === 0 ? (
            <div className="empty-state">
              <strong>Sem pedidos</strong>
              Não foram criados pedidos neste período.
            </div>
          ) : (
            <>
              <h2 className="section-title">Por estado</h2>
              <dl className="kv">
                {ESTADOS.map((e) => (
                  <div key={e} className="kv-row">
                    <dt>{NOMES_ESTADO_PEDIDO[e]}</dt>
                    <dd>{r.porEstado[e]}</dd>
                  </div>
                ))}
              </dl>

              <h2 className="section-title">Por mês de criação</h2>
              <div
                className="table-wrap"
                role="region"
                aria-label="Por mês (desliza para o lado)"
                // Uma região que desliza tem de receber foco pelo teclado (axe: scrollable-region-focusable).
                // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
                tabIndex={0}
              >
                <table className="table tabela-cartoes">
                  <caption className="sr-only">Pedidos criados em cada mês e o que lhes aconteceu</caption>
                  <thead>
                    <tr>
                      <th scope="col">Mês</th>
                      <th scope="col" className="num">
                        Criados
                      </th>
                      <th scope="col" className="num">
                        Satisfeitos
                      </th>
                      <th scope="col" className="num">
                        Fechados sem satisfação
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.porMes.map((m) => (
                      <tr key={m.mes}>
                        <th scope="row">{nomeMes(m.mes)}</th>
                        <td className="num" data-rotulo="Criados">
                          {m.criados}
                        </td>
                        <td className="num" data-rotulo="Satisfeitos">
                          {m.satisfeitos}
                        </td>
                        <td className="num" data-rotulo="Fechados sem satisfação">
                          {m.fechadosSemSatisfacao}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <h2 className="section-title">O que faltou</h2>
              {r.competenciasEmFalta.length === 0 ? (
                <p className="sub">Nenhum pedido do período fechou sem satisfação.</p>
              ) : (
                <>
                  <p className="sub">Competências pedidas nos pedidos fechados sem satisfação.</p>
                  <ul className="lista-falta">
                    {r.competenciasEmFalta.map((c) => (
                      <li key={c.competenciaId}>
                        {c.nome}: {c.pedidos} {c.pedidos === 1 ? 'pedido' : 'pedidos'}
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </>
          )}
          <p className="sub">
            Contam os pedidos criados no período. A taxa de satisfação divide os satisfeitos pelos pedidos já
            fechados; os que estão em curso ainda não contam. O tempo vai da criação até à atribuição da
            última vaga.
          </p>
        </>
      )}
    </div>
  );
}
