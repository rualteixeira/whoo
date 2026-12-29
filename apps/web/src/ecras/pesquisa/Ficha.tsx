import {
  ErroApi,
  NOMES_SITUACAO_CERTIFICACAO,
  NOMES_TIPO_CERTIFICACAO,
  textoValor,
  type CompetenciaResultado,
  type Ficha as DadosFicha,
} from '@whoo/contracts';
import { useEffect, useState } from 'react';
import { api, mensagemDeErro } from '../../api.ts';
import { EditorDisponibilidade } from '../../componentes/EditorDisponibilidade.tsx';
import { ProporParaPedido } from '../../componentes/ProporParaPedido.tsx';
import { dataCurta, dia, ha, textoDisponibilidade } from '../../formato.ts';
import { CLASSE_SITUACAO } from '../perfil/Desenvolvimento.tsx';

interface Props {
  pessoaId: string;
  podePesquisar: boolean;
  /** RF13: requisitante ou gestor de recursos (a API volta a verificar). */
  podePropor: boolean;
  avisar(msg: string): void;
}

interface Linha extends CompetenciaResultado {
  areas: string[];
}

/** RF26: uma competência em várias áreas conta uma só vez; mostra-se com as áreas todas. */
function linhasDa(f: DadosFicha): Linha[] {
  const porId = new Map<string, Linha>();
  for (const a of f.areas)
    for (const c of a.competencias) {
      const l = porId.get(c.competenciaId);
      if (l) l.areas.push(a.nome);
      else porId.set(c.competenciaId, { ...c, areas: [a.nome] });
    }
  return [...porId.values()];
}

/** RF10 e RF32: a ficha do colaborador, com validação pela chefia direta (RF05). */
export function Ficha({ pessoaId, podePesquisar, podePropor, avisar }: Props) {
  const [ficha, setFicha] = useState<DadosFicha | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [versao, setVersao] = useState(0);
  const [aValidar, setAValidar] = useState<string | null>(null);

  useEffect(() => {
    api
      .ficha(pessoaId)
      .then(setFicha)
      .catch((e: unknown) =>
        setErro(
          e instanceof ErroApi && e.estado === 403
            ? 'Não tens acesso aos níveis desta pessoa.'
            : e instanceof ErroApi && e.estado === 404
              ? 'Esta pessoa não existe ou já não está ativa.'
              : 'Não foi possível carregar a ficha.',
        ),
      );
  }, [pessoaId, versao]);

  async function validar(c: Linha) {
    setAValidar(c.competenciaId);
    try {
      await api.validar(pessoaId, c.competenciaId);
      avisar(`${c.nome} validado.`);
      setVersao((v) => v + 1);
    } catch (x) {
      avisar(mensagemDeErro(x, 'Não foi possível validar.'));
    } finally {
      setAValidar(null);
    }
  }

  const voltar = podePesquisar && (
    <div>
      <a className="btn" href="#/pesquisa">
        Voltar à pesquisa
      </a>
    </div>
  );

  if (!ficha)
    return (
      <div className="page">
        {erro ? (
          <>
            <p className="error" role="alert">
              {erro}
            </p>
            {voltar}
          </>
        ) : (
          <p className="sub">A carregar…</p>
        )}
      </div>
    );

  const linhas = linhasDa(ficha);
  const desatualizadas = linhas.filter((l) => l.desatualizada).length;
  const ingles = linhas.find((l) => l.valor.tipo === 'cefr' && l.nome === 'Inglês');
  const resumo = [
    ficha.funcaoAtual ?? ficha.cargo ?? 'Sem função indicada',
    ficha.chefia && `Team lead: ${ficha.chefia.nome}`,
    textoDisponibilidade(ficha.disponibilidade),
    ingles && `Inglês ${textoValor(ingles.valor)}`,
  ].filter(Boolean);

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>{ficha.nome}</h1>
          <p>{resumo.join(' · ')}</p>
        </div>
        {voltar}
      </div>

      {desatualizadas > 0 && (
        <div className="callout-md warn">
          <p>
            <strong>Perfil desatualizado.</strong>{' '}
            {desatualizadas === 1
              ? '1 competência não é confirmada'
              : `${desatualizadas} competências não são confirmadas`}{' '}
            há mais de {ficha.limiarFrescuraMeses} meses. Antes de propor esta pessoa, confirma os níveis com
            ela.
          </p>
        </div>
      )}

      <div className="detail-split">
        <div className="stack-sm">
          {linhas.length === 0 ? (
            <div className="empty-state">
              <strong>Ainda sem respostas</strong>
              Esta pessoa ainda não preencheu o questionário de competências.
            </div>
          ) : (
            <div
              className="table-wrap"
              role="region"
              aria-label="Competências (desliza para o lado)"
              // Uma região que desliza tem de receber foco pelo teclado (axe: scrollable-region-focusable).
              // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
              tabIndex={0}
            >
              <table className="table tabela-cartoes">
                <caption className="sr-only">Competências de {ficha.nome}</caption>
                <thead>
                  <tr>
                    <th scope="col" style={{ width: '30%' }}>
                      Competência
                    </th>
                    <th scope="col" style={{ width: '26%' }}>
                      Área
                    </th>
                    <th scope="col" style={{ width: '12%' }}>
                      Nível
                    </th>
                    <th scope="col" style={{ width: '32%' }}>
                      Estado
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {linhas.map((c) => (
                    <tr key={c.competenciaId}>
                      <th scope="row" style={{ fontWeight: 400 }}>
                        {c.nome}
                      </th>
                      <td data-rotulo="Área">{c.areas.join(', ')}</td>
                      <td data-rotulo="Nível">
                        <div
                          className="matrix-cell lvl"
                          data-level={c.valor.tipo === 'nivel' ? c.valor.nivel : undefined}
                        >
                          {textoValor(c.valor)}
                        </div>
                      </td>
                      <td data-rotulo="Estado">
                        <div className="chips">
                          <span className={c.validacao ? 'tag' : 'tag tag-line'}>
                            {c.validacao ? 'Validado' : 'Declarado'}
                          </span>
                          {c.desatualizada && <span className="tag tag-warn">Desatualizado</span>}
                          {ficha.podeValidar && !c.validacao && c.valor.tipo === 'nivel' && (
                            <button
                              type="button"
                              className="btn btn-small"
                              disabled={aValidar !== null}
                              aria-label={`Validar ${c.nome}`}
                              onClick={() => void validar(c)}
                            >
                              Validar nível
                            </button>
                          )}
                        </div>
                        <div className="sub">
                          {c.validacao
                            ? `Por ${c.validacao.porNome ?? 'outra pessoa'}, ${dataCurta(c.validacao.em)}`
                            : `Confirmado ${ha(c.confirmadaEm)}`}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="sub">
            Níveis de 0 a 4; os idiomas usam CEFR. N/A quer dizer que a pessoa não consegue avaliar. Um nível
            validado foi confirmado pela chefia direta. A definição de cada nível ainda está por confirmar.
          </p>
        </div>
        <aside>
          {podePropor && <ProporParaPedido pessoaId={ficha.pessoaId} nome={ficha.nome} avisar={avisar} />}
          <div className="callout">
            <h2>Caracterização</h2>
            <dl className="kv">
              <div className="kv-row">
                <dt>Anos em TI</dt>
                <dd>{ficha.anosTi ?? 'Sem resposta'}</dd>
              </div>
              <div className="kv-row">
                <dt>Especialidades</dt>
                <dd>
                  {ficha.especialidades.length
                    ? ficha.especialidades.map((e) => (
                        <span key={e.nome} className="tag tag-line">
                          {e.nome} · {e.anos} {e.anos === 1 ? 'ano' : 'anos'}
                        </span>
                      ))
                    : 'Sem resposta'}
                </dd>
              </div>
              <div className="kv-row">
                <dt>Funções anteriores</dt>
                <dd>
                  {ficha.funcoesAnteriores.length
                    ? ficha.funcoesAnteriores.map((f) => (
                        <span key={f} className="tag tag-line">
                          {f}
                        </span>
                      ))
                    : 'Sem resposta'}
                </dd>
              </div>
            </dl>
          </div>
          <div className="callout">
            <h2>Certificações</h2>
            {ficha.certificacoes.length === 0 ? (
              <p className="sub">Sem certificações registadas.</p>
            ) : (
              <ul className="lista-simples">
                {ficha.certificacoes.map((c, i) => (
                  <li key={`${c.nome}-${i}`}>
                    {c.nome}
                    <div className="sub">
                      {[
                        c.tipo && c.tipo !== 'obtida' ? NOMES_TIPO_CERTIFICACAO[c.tipo] : null,
                        c.entidade,
                        c.ano,
                        c.validade ? `até ${dia(c.validade)}` : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </div>
                    {c.situacao && c.situacao !== 'valida' && (
                      <span className={CLASSE_SITUACAO[c.situacao]}>
                        {NOMES_SITUACAO_CERTIFICACAO[c.situacao]}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
          {((ficha.podePartilhar?.length ?? 0) > 0 || ficha.querDesenvolver) && (
            <div className="callout">
              <h2>Interesses</h2>
              <dl className="kv">
                {(ficha.podePartilhar?.length ?? 0) > 0 && (
                  <div className="kv-row">
                    <dt>Dá formação ou mentoria em</dt>
                    <dd>
                      {ficha.podePartilhar!.map((a) => (
                        <span key={a} className="tag tag-line">
                          {a}
                        </span>
                      ))}
                    </dd>
                  </div>
                )}
                {ficha.querDesenvolver && (
                  <div className="kv-row">
                    <dt>Quer desenvolver</dt>
                    <dd>
                      {ficha.querDesenvolver.length
                        ? ficha.querDesenvolver.map((x) => (
                            <span key={x.area} className="tag tag-line">
                              {x.area}
                              {x.prioritario && ' · prioridade'}
                            </span>
                          ))
                        : 'Sem resposta'}
                    </dd>
                  </div>
                )}
              </dl>
              {ficha.querDesenvolver && (
                <p className="sub">
                  O que quer desenvolver só o veem a pessoa, a cadeia de chefias e o admin.
                </p>
              )}
            </div>
          )}
          {ficha.podeAlterarDisponibilidade && (
            <EditorDisponibilidade
              key={ficha.disponibilidade?.atualizadaEm ?? 'nenhuma'}
              pessoaId={ficha.pessoaId}
              atual={ficha.disponibilidade}
              titulo="Disponibilidade"
              aoGuardar={() => setVersao((v) => v + 1)}
              avisar={avisar}
            />
          )}
        </aside>
      </div>
    </div>
  );
}
