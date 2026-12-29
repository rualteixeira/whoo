import {
  DECISOES_POSSIVEIS,
  ErroApi,
  NOMES_ESTADO_ATRIBUICAO,
  NOMES_ESTADO_PEDIDO,
  textoValor,
  type DetalhePedido,
  type EstadoAtribuicao,
  type EstadoPedido,
  type EventoPedido,
  type ResultadoPesquisa,
} from '@whoo/contracts';
import { useEffect, useState, type FormEvent } from 'react';
import { api } from '../../api.ts';
import {
  dataCurta,
  dia,
  ha,
  hora,
  meses,
  textoDisponibilidade,
  textoMinimo,
  tituloPedido,
} from '../../formato.ts';
import { CLASSE_ESTADO } from './Pedidos.tsx';

interface Props {
  pedidoId: string;
  avisar(msg: string): void;
}

const SUGESTOES = 10;

const VERBO_DECISAO: Record<Exclude<EstadoAtribuicao, 'proposto'>, string> = {
  aceite: 'Aceitar',
  rejeitado: 'Rejeitar',
  atribuido: 'Atribuir',
};
const PASSADO_DECISAO: Record<string, string> = {
  aceite: 'aceitou',
  rejeitado: 'rejeitou',
  atribuido: 'atribuiu',
};
const CLASSE_ATRIBUICAO: Record<EstadoAtribuicao, string> = {
  proposto: 'tag tag-line',
  aceite: 'tag tag-sky',
  rejeitado: 'tag tag-line',
  atribuido: 'tag',
};

function textoEvento(e: EventoPedido): string {
  const pessoa = e.pessoa?.nome ?? '';
  switch (e.tipo) {
    case 'criado':
      return `${e.autor.nome} criou o pedido.`;
    case 'proposta':
      return `${e.autor.nome} propôs ${pessoa}.`;
    case 'decisao':
      return `${e.autor.nome} ${PASSADO_DECISAO[e.para ?? ''] ?? 'decidiu sobre'} ${pessoa}.`;
    case 'estado':
      return `O pedido passou a ${NOMES_ESTADO_PEDIDO[e.para as EstadoPedido].toLowerCase()} (${e.autor.nome}).`;
  }
}

/** RF12 a RF15: o pedido, os candidatos, as decisões e o histórico. */
export function Pedido({ pedidoId, avisar }: Props) {
  const [pedido, setPedido] = useState<DetalhePedido | null>(null);
  const [sugestoes, setSugestoes] = useState<ResultadoPesquisa | null>(null);
  const [soDisponiveis, setSoDisponiveis] = useState(false);
  const [versao, setVersao] = useState(0);
  const [erro, setErro] = useState<string | null>(null);
  const [aGuardar, setAGuardar] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [erroMotivo, setErroMotivo] = useState<string | null>(null);

  useEffect(() => {
    api
      .pedido(pedidoId)
      .then(setPedido)
      .catch((e: unknown) =>
        setErro(e instanceof ErroApi ? e.message : 'Não foi possível carregar o pedido.'),
      );
  }, [pedidoId, versao]);

  const podePropor = pedido?.pode.propor ?? false;
  useEffect(() => {
    if (!podePropor) return;
    let atual = true;
    api
      .sugestoesPedido(pedidoId, { soDisponiveis })
      .then((s) => atual && setSugestoes(s))
      .catch(() => atual && setSugestoes(null));
    return () => {
      atual = false;
    };
  }, [pedidoId, podePropor, soDisponiveis, versao]);

  async function agir(acao: () => Promise<unknown>, aviso: string) {
    setAGuardar(true);
    try {
      await acao();
      avisar(aviso);
      setVersao((v) => v + 1);
    } catch (e) {
      avisar(e instanceof ErroApi ? e.message : 'Não foi possível guardar.');
    } finally {
      setAGuardar(false);
    }
  }

  async function fechar(e: FormEvent) {
    e.preventDefault();
    if (!motivo.trim()) {
      setErroMotivo('Indica o motivo.');
      return;
    }
    setErroMotivo(null);
    await agir(() => api.fecharPedido(pedidoId, motivo), 'Pedido fechado sem satisfação.');
  }

  const voltar = (
    <a className="btn" href="#/pedidos">
      Voltar aos pedidos
    </a>
  );

  if (!pedido)
    return (
      <div className="page">
        {erro ? (
          <>
            <p className="error" role="alert">
              {erro}
            </p>
            <div>{voltar}</div>
          </>
        ) : (
          <p className="sub">A carregar…</p>
        )}
      </div>
    );

  const titulo = tituloPedido(pedido);
  const jaNoPedido = new Set(pedido.atribuicoes.map((a) => a.pessoa.pessoaId));

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>{titulo}</h1>
          <p>
            <span className={CLASSE_ESTADO[pedido.estado]}>{NOMES_ESTADO_PEDIDO[pedido.estado]}</span> Pedido
            por {pedido.requisitante.nome} a {dataCurta(pedido.criadoEm)}.
          </p>
        </div>
        {voltar}
      </div>

      {pedido.estado === 'fechado_sem_satisfacao' && pedido.motivoFecho && (
        <div className="callout-md warn">
          <p>
            <strong>Fechado sem satisfação.</strong> Motivo: {pedido.motivoFecho}
          </p>
        </div>
      )}

      <div className="detail-split">
        <div className="stack-sm">
          <section aria-labelledby="titulo-candidatos" className="stack-sm secao-pedido">
            <h2 id="titulo-candidatos" className="section-title">
              Candidatos
            </h2>
            {pedido.atribuicoes.length === 0 ? (
              <div className="empty-state">
                <strong>Ainda sem candidatos</strong>
                {podePropor ? 'Propõe alguém a partir das sugestões abaixo.' : 'Ninguém foi proposto.'}
              </div>
            ) : (
              <div
                className="table-wrap"
                role="region"
                aria-label="Candidatos (desliza para o lado)"
                // Uma região que desliza tem de receber foco pelo teclado (axe: scrollable-region-focusable).
                // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
                tabIndex={0}
              >
                <table className="table tabela-cartoes">
                  <caption className="sr-only">Candidatos propostos para {titulo}</caption>
                  <thead>
                    <tr>
                      <th scope="col">Colaborador</th>
                      <th scope="col">Estado</th>
                      <th scope="col">Proposta</th>
                      <th scope="col">Decisão</th>
                      {pedido.pode.decidir && <th scope="col">Ações</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {pedido.atribuicoes.map((a) => (
                      <tr key={a.id}>
                        <td>
                          <a href={`#/pessoa/${a.pessoa.pessoaId}`}>{a.pessoa.nome}</a>
                        </td>
                        <td data-rotulo="Estado">
                          <span className={CLASSE_ATRIBUICAO[a.estado]}>
                            {NOMES_ESTADO_ATRIBUICAO[a.estado]}
                          </span>
                        </td>
                        <td data-rotulo="Proposta">
                          {a.propostaPor.nome}
                          <div className="sub">{dataCurta(a.propostaEm)}</div>
                        </td>
                        <td data-rotulo="Decisão">
                          {a.decididaPor ? (
                            <>
                              {a.decididaPor.nome}
                              <div className="sub">{dataCurta(a.decididaEm!)}</div>
                            </>
                          ) : (
                            'Por decidir'
                          )}
                        </td>
                        {pedido.pode.decidir && (
                          <td data-rotulo="Ações">
                            <div className="pick-row">
                              {DECISOES_POSSIVEIS[a.estado].map((d) => {
                                const decisao = d as Exclude<EstadoAtribuicao, 'proposto'>;
                                const cheio =
                                  decisao === 'atribuido' && pedido.atribuidos >= pedido.quantidade;
                                return (
                                  <button
                                    key={d}
                                    type="button"
                                    className={
                                      decisao === 'atribuido' ? 'btn btn-small btn-primary' : 'btn btn-small'
                                    }
                                    disabled={aGuardar || cheio}
                                    aria-label={`${VERBO_DECISAO[decisao]} ${a.pessoa.nome}`}
                                    onClick={() =>
                                      void agir(
                                        () => api.decidir(pedidoId, a.id, { estado: decisao }),
                                        `${a.pessoa.nome}: ${NOMES_ESTADO_ATRIBUICAO[decisao].toLowerCase()}.`,
                                      )
                                    }
                                  >
                                    {VERBO_DECISAO[decisao]}
                                  </button>
                                );
                              })}
                            </div>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {podePropor && (
            <section aria-labelledby="titulo-sugestoes" className="stack-sm secao-pedido">
              <h2 id="titulo-sugestoes" className="section-title">
                Candidatos sugeridos
              </h2>
              <p className="sub">
                Quem cumpre o perfil pretendido, pela mesma ordem da pesquisa. Atribuir alguém não muda a
                disponibilidade dessa pessoa.
              </p>
              <label className="pick" style={{ alignSelf: 'flex-start' }}>
                <input
                  type="checkbox"
                  checked={soDisponiveis}
                  onChange={(e) => setSoDisponiveis(e.target.checked)}
                />
                Só quem está disponível a {dia(pedido.dataInicio)}
              </label>
              {sugestoes && (
                <>
                  <p className="sub" role="status">
                    {sugestoes.total === 1
                      ? '1 colaborador cumpre o perfil.'
                      : `${sugestoes.total} colaboradores cumprem o perfil.`}
                    {sugestoes.total > SUGESTOES && ` Mostram-se os ${SUGESTOES} mais adequados.`}
                  </p>
                  {sugestoes.pessoas.length > 0 ? (
                    <div
                      className="table-wrap"
                      role="region"
                      aria-label="Sugestões (desliza para o lado)"
                      // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
                      tabIndex={0}
                    >
                      <table className="table tabela-cartoes">
                        <caption className="sr-only">Candidatos sugeridos para {titulo}</caption>
                        <thead>
                          <tr>
                            <th scope="col">Colaborador</th>
                            <th scope="col">Competências</th>
                            <th scope="col">Disponibilidade</th>
                            <th scope="col">Perfil</th>
                            <th scope="col">
                              <span className="sr-only">Propor</span>
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {sugestoes.pessoas.slice(0, SUGESTOES).map((p) => (
                            <tr key={p.pessoaId}>
                              <td>
                                <a href={`#/pessoa/${p.pessoaId}`}>{p.nome}</a>
                                <div className="sub">{p.funcaoAtual ?? p.cargo ?? ''}</div>
                              </td>
                              <td data-rotulo="Competências">
                                <div className="chips">
                                  {p.competencias.map((c) => (
                                    <span
                                      key={c.competenciaId}
                                      className={c.validacao ? 'tag' : 'tag tag-line'}
                                    >
                                      {c.nome} {textoValor(c.valor)} ·{' '}
                                      {c.validacao ? 'validado' : 'declarado'}
                                    </span>
                                  ))}
                                </div>
                              </td>
                              <td data-rotulo="Disponibilidade">{textoDisponibilidade(p.disponibilidade)}</td>
                              <td data-rotulo="Perfil">
                                {p.desatualizado && <span className="tag tag-warn">Desatualizado</span>}{' '}
                                {p.atualizadoEm ? `Atualizado ${ha(p.atualizadoEm)}` : 'Sem respostas'}
                              </td>
                              <td>
                                {jaNoPedido.has(p.pessoaId) ? (
                                  <span className="sub">Já proposto</span>
                                ) : (
                                  <button
                                    type="button"
                                    className="btn btn-small"
                                    disabled={aGuardar}
                                    aria-label={`Propor ${p.nome}`}
                                    onClick={() =>
                                      void agir(
                                        () => api.propor(pedidoId, p.pessoaId),
                                        `${p.nome} proposto para ${titulo}.`,
                                      )
                                    }
                                  >
                                    Propor
                                  </button>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <div className="empty-state">
                      <strong>Ninguém cumpre este perfil</strong>
                      {soDisponiveis
                        ? 'Experimenta incluir quem ainda não está disponível nessa data.'
                        : 'Ninguém na área tem estes níveis.'}
                    </div>
                  )}
                </>
              )}
            </section>
          )}
        </div>

        <aside>
          <div className="callout">
            <h2>Resumo</h2>
            <dl className="kv">
              <div className="kv-row">
                <dt>Vagas</dt>
                <dd>
                  {pedido.atribuidos} de {pedido.quantidade} atribuídas
                </dd>
              </div>
              <div className="kv-row">
                <dt>Início</dt>
                <dd>{dia(pedido.dataInicio)}</dd>
              </div>
              <div className="kv-row">
                <dt>Duração</dt>
                <dd>{meses(pedido.duracaoMeses)}</dd>
              </div>
              <div className="kv-row">
                <dt>Perfil pretendido</dt>
                <dd>
                  <ul className="lista-condicoes">
                    {pedido.condicoes.map((c, i) => (
                      <li key={i}>
                        {i > 0 && <span className="sub">e </span>}
                        {c.alternativas.map((a) => textoMinimo(a.nome, a.minimo)).join(' ou ')}
                      </li>
                    ))}
                  </ul>
                </dd>
              </div>
              {pedido.descricao && (
                <div className="kv-row">
                  <dt>Notas</dt>
                  <dd>{pedido.descricao}</dd>
                </div>
              )}
            </dl>
          </div>

          {(pedido.pode.passarAEmAvaliacao || pedido.pode.fechar) && (
            <div className="callout">
              <h2>Estado do pedido</h2>
              <p>
                Fica satisfeito sozinho quando todas as vagas estiverem atribuídas. Um pedido fechado não
                reabre.
              </p>
              {pedido.pode.passarAEmAvaliacao && (
                <button
                  type="button"
                  className="btn"
                  disabled={aGuardar}
                  onClick={() =>
                    void agir(() => api.passarAEmAvaliacao(pedidoId), 'Pedido passou a em avaliação.')
                  }
                >
                  Passar a em avaliação
                </button>
              )}
              {pedido.pode.fechar && (
                <form onSubmit={(e) => void fechar(e)} noValidate className="form" style={{ gap: 10 }}>
                  <label className="filter">
                    Motivo do fecho
                    <textarea
                      rows={3}
                      maxLength={1000}
                      value={motivo}
                      aria-invalid={erroMotivo !== null}
                      aria-describedby={erroMotivo ? 'erro-motivo' : undefined}
                      onChange={(e) => setMotivo(e.target.value)}
                    />
                  </label>
                  {erroMotivo && (
                    <p id="erro-motivo" className="error" role="alert">
                      {erroMotivo}
                    </p>
                  )}
                  <button type="submit" className="btn" disabled={aGuardar}>
                    Fechar sem satisfação
                  </button>
                </form>
              )}
            </div>
          )}

          <div className="callout">
            <h2>Histórico</h2>
            <ol className="historico-pedido">
              {pedido.historico.map((e, i) => (
                <li key={i}>
                  <span>{textoEvento(e)}</span>
                  {e.motivo && <span className="sub">Motivo: {e.motivo}</span>}
                  <span className="sub">
                    {dataCurta(e.em)}, {hora(e.em)}
                  </span>
                </li>
              ))}
            </ol>
          </div>
        </aside>
      </div>
    </div>
  );
}
