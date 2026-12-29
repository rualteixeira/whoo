import {
  ErroApi,
  EstadoPedido,
  NOMES_ESTADO_PEDIDO,
  type FiltroPedidos,
  type ListaPedidos,
} from '@whoo/contracts';
import { useEffect, useState, type CSSProperties } from 'react';
import { api } from '../../api.ts';
import { dia, ha, meses, textoMinimo, tituloPedido } from '../../formato.ts';

export const CLASSE_ESTADO: Record<EstadoPedido, string> = {
  aberto: 'tag tag-action',
  em_avaliacao: 'tag tag-warn',
  satisfeito: 'tag',
  fechado_sem_satisfacao: 'tag tag-line',
};
const COR_ESTADO: Record<EstadoPedido, string> = {
  aberto: 'var(--action)',
  em_avaliacao: 'var(--warn)',
  satisfeito: 'var(--ok)',
  fechado_sem_satisfacao: 'var(--faint)',
};
const NOMES_PERCURSO: Record<EstadoPedido, string> = {
  aberto: 'Abertos',
  em_avaliacao: 'Em avaliação',
  satisfeito: 'Satisfeitos',
  fechado_sem_satisfacao: 'Fechados sem satisfação',
};

/** RF14 e RF16: os pedidos da área, por estado, com filtros. */
export function Pedidos() {
  const [filtro, setFiltro] = useState<FiltroPedidos>({});
  const [lista, setLista] = useState<ListaPedidos | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const chave = JSON.stringify(filtro);

  useEffect(() => {
    let atual = true;
    api
      .pedidos(JSON.parse(chave) as FiltroPedidos)
      .then((l) => {
        if (!atual) return;
        setLista(l);
        setErro(null);
      })
      .catch((e: unknown) => {
        if (atual) setErro(e instanceof ErroApi ? e.message : 'Não foi possível carregar os pedidos.');
      });
    return () => {
      atual = false;
    };
  }, [chave]);

  const mudar = (f: Partial<FiltroPedidos>) => {
    const novo: FiltroPedidos = { ...filtro, ...f };
    for (const k of Object.keys(novo) as (keyof FiltroPedidos)[]) if (!novo[k]) delete novo[k];
    setFiltro(novo);
  };

  const total = lista ? Object.values(lista.porEstado).reduce((a, b) => a + b, 0) : 0;
  const passos: { estado: EstadoPedido | undefined; nome: string; n: number }[] = lista
    ? [
        { estado: undefined, nome: 'Todos', n: total },
        ...EstadoPedido.options.map((e) => ({ estado: e, nome: NOMES_PERCURSO[e], n: lista.porEstado[e] })),
      ]
    : [];

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Pedidos de recursos</h1>
          <p>Quem pediu, o que falta e quem satisfez cada pedido.</p>
        </div>
        {lista?.podeCriar && (
          <div>
            <a className="btn btn-primary" href="#/pedidos/novo">
              Novo pedido
            </a>
          </div>
        )}
      </div>

      {erro && (
        <p className="error" role="alert">
          {erro}
        </p>
      )}
      {!lista && !erro && <p className="sub">A carregar…</p>}

      {lista && (
        <>
          <div className="pipeline pipeline-pedidos" role="group" aria-label="Estado do pedido">
            {passos.map((p) => (
              <button
                key={p.nome}
                type="button"
                className="pipe-step"
                aria-pressed={filtro.estado === p.estado}
                onClick={() => mudar({ estado: p.estado })}
              >
                <span className="pipe-name">{p.nome}</span>
                <span className="pipe-count">{p.n}</span>
              </button>
            ))}
          </div>

          <section aria-label="Filtros" className="toolbar">
            <label className="filter">
              Requisitante
              <select
                value={filtro.requisitanteId ?? ''}
                onChange={(e) => mudar({ requisitanteId: e.target.value })}
              >
                <option value="">Todos</option>
                {lista.requisitantes.map((r) => (
                  <option key={r.pessoaId} value={r.pessoaId}>
                    {r.nome}
                  </option>
                ))}
              </select>
            </label>
            <label className="filter">
              Colaborador atribuído
              <select
                value={filtro.atribuidoId ?? ''}
                onChange={(e) => mudar({ atribuidoId: e.target.value })}
              >
                <option value="">Todos</option>
                {lista.atribuidos.map((r) => (
                  <option key={r.pessoaId} value={r.pessoaId}>
                    {r.nome}
                  </option>
                ))}
              </select>
            </label>
            <label className="filter">
              Criados a partir de
              <input type="date" value={filtro.de ?? ''} onChange={(e) => mudar({ de: e.target.value })} />
            </label>
            <label className="filter">
              Criados até
              <input type="date" value={filtro.ate ?? ''} onChange={(e) => mudar({ ate: e.target.value })} />
            </label>
          </section>

          <p className="sub" role="status">
            {lista.pedidos.length === 1 ? '1 pedido.' : `${lista.pedidos.length} pedidos.`}
          </p>

          {lista.pedidos.length > 0 ? (
            <ul className="req-grid" aria-label="Pedidos">
              {lista.pedidos.map((p) => (
                <li
                  key={p.id}
                  className="req-card"
                  style={{ '--accent': COR_ESTADO[p.estado] } as CSSProperties}
                >
                  <div className="req-vote">
                    <span className="req-votes">
                      {p.atribuidos}/{p.quantidade}
                    </span>
                    <span className="sub" style={{ fontSize: 11, textAlign: 'center' }}>
                      {p.quantidade === 1 ? 'vaga' : 'vagas'}
                    </span>
                  </div>
                  <div className="req-body">
                    <h2 className="req-title">
                      <a href={`#/pedido/${p.id}`}>{tituloPedido(p)}</a>
                    </h2>
                    <div className="chips">
                      {p.condicoes.map((c, i) => (
                        <span key={i} className="tag tag-sky">
                          {c.alternativas.map((a) => textoMinimo(a.nome, a.minimo)).join(' ou ')}
                        </span>
                      ))}
                    </div>
                    <p className="sub" style={{ margin: 0 }}>
                      Início a {dia(p.dataInicio)}, {meses(p.duracaoMeses)}.
                      {p.emAvaliacao > 0 &&
                        ` ${p.emAvaliacao === 1 ? '1 candidato' : `${p.emAvaliacao} candidatos`} por decidir.`}
                    </p>
                    <div className="req-meta">
                      <span className={CLASSE_ESTADO[p.estado]}>{NOMES_ESTADO_PEDIDO[p.estado]}</span>
                      <span>
                        Pedido por {p.requisitante.nome} {ha(p.criadoEm)}
                      </span>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <div className="empty-state">
              <strong>Sem pedidos com estes filtros</strong>
              Escolhe outro estado ou limpa os filtros.
            </div>
          )}
        </>
      )}
    </div>
  );
}
