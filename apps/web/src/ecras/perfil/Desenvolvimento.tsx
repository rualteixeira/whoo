import {
  ErroApi,
  NOMES_ESTADO_PROPOSTA,
  NOMES_SITUACAO_CERTIFICACAO,
  NOMES_TIPO_CERTIFICACAO,
  TipoCertificacao,
  type Catalogo,
  type Certificacao,
  type Desenvolvimento as DadosDesenvolvimento,
  type GuardarCertificacao,
  type InteresseArea,
  type MinhaProposta,
  type SituacaoCertificacao,
} from '@whoo/contracts';
import { useEffect, useId, useState, type FormEvent } from 'react';
import { api } from '../../api.ts';
import { ProporOutras } from '../../componentes/ProporOutras.tsx';
import { dataCurta, dia } from '../../formato.ts';

interface Props {
  avisar(msg: string): void;
}

export const CLASSE_SITUACAO: Record<SituacaoCertificacao, string> = {
  valida: 'tag',
  a_expirar: 'tag tag-warn',
  expirada: 'tag tag-warn',
  por_confirmar: 'tag tag-line',
};

/** RF29, RF30 e F05: certificações, interesses, funções futuras, idiomas e propostas. */
export function Desenvolvimento({ avisar }: Props) {
  const [catalogo, setCatalogo] = useState<Catalogo | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    api
      .catalogo()
      .then(setCatalogo)
      .catch((e: unknown) => setErro(e instanceof ErroApi ? e.message : 'Não foi possível carregar.'));
  }, []);

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Certificações e interesses</h1>
          <p>
            O que tens, o que estás a preparar e o que gostavas de aprender ou ensinar. Não são níveis e não
            servem para avaliar o desempenho.
          </p>
        </div>
        <div>
          <a className="btn" href="#/cv">
            Sugestões a partir do CV
          </a>
        </div>
      </div>
      {erro && (
        <p className="error" role="alert">
          {erro}
        </p>
      )}
      <Certificacoes avisar={avisar} />
      {catalogo && <Interesses catalogo={catalogo} avisar={avisar} />}
      <Propostas avisar={avisar} />
    </div>
  );
}

// ================================================================ certificações

const VAZIA: GuardarCertificacao = {
  tipo: 'obtida',
  designacao: '',
  entidade: null,
  ano: null,
  validade: null,
  semValidade: false,
  identificador: null,
};

function Certificacoes({ avisar }: Props) {
  const id = useId();
  const [lista, setLista] = useState<Certificacao[] | null>(null);
  const [versao, setVersao] = useState(0);
  const [aEditar, setAEditar] = useState<Certificacao | 'nova' | null>(null);

  useEffect(() => {
    api
      .certificacoes()
      .then((r) => setLista(r.certificacoes))
      .catch(() => setLista([]));
  }, [versao]);

  async function apagar(c: Certificacao) {
    if (!window.confirm(`Apagar «${c.designacao}»?`)) return;
    try {
      await api.apagarCertificacao(c.id);
      avisar('Certificação apagada.');
      setVersao((v) => v + 1);
    } catch (e) {
      avisar(e instanceof ErroApi ? e.message : 'Não foi possível apagar.');
    }
  }

  const alertas = lista?.filter((c) => c.situacao === 'a_expirar' || c.situacao === 'expirada') ?? [];

  return (
    <section className="stack stack-sm" aria-labelledby={`${id}-titulo`}>
      <h2 className="section-title" id={`${id}-titulo`}>
        Certificações
      </h2>
      {alertas.map((c) => (
        <div key={c.id} className="callout-md warn">
          <p>
            <strong>{c.designacao}</strong> {c.situacao === 'expirada' ? 'expirou' : 'expira'} a{' '}
            {dia(c.validade!)}. Se já a renovaste, atualiza a validade.
          </p>
        </div>
      ))}
      {!lista ? (
        <p className="sub">A carregar…</p>
      ) : lista.length === 0 ? (
        <div className="empty-state">
          <strong>Sem certificações registadas</strong>
          Regista as que tens, as que estás a preparar e as que te interessam.
        </div>
      ) : (
        <div
          className="table-wrap"
          role="region"
          aria-label="Certificações (desliza para o lado)"
          // Uma região que desliza tem de receber foco pelo teclado (axe: scrollable-region-focusable).
          // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
          tabIndex={0}
        >
          <table className="table tabela-cartoes">
            <caption className="sr-only">As tuas certificações</caption>
            <thead>
              <tr>
                <th scope="col">Certificação</th>
                <th scope="col">Tipo</th>
                <th scope="col">Ano</th>
                <th scope="col">Validade</th>
                <th scope="col">
                  <span className="sr-only">Ações</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {lista.map((c) => (
                <tr key={c.id}>
                  <td>
                    {c.designacao}
                    {(c.entidade || c.identificador) && (
                      <div className="sub">{[c.entidade, c.identificador].filter(Boolean).join(' · ')}</div>
                    )}
                  </td>
                  <td data-rotulo="Tipo">{NOMES_TIPO_CERTIFICACAO[c.tipo]}</td>
                  <td data-rotulo="Ano">{c.ano ?? 'Sem resposta'}</td>
                  <td data-rotulo="Validade">
                    {c.situacao ? (
                      <>
                        <span className={CLASSE_SITUACAO[c.situacao]}>
                          {NOMES_SITUACAO_CERTIFICACAO[c.situacao]}
                        </span>
                        <div className="sub">
                          {c.semValidade ? 'Não expira' : c.validade ? `Até ${dia(c.validade)}` : ''}
                        </div>
                      </>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td>
                    <div className="pick-row">
                      <button
                        type="button"
                        className="btn btn-small"
                        aria-label={`Editar ${c.designacao}`}
                        onClick={() => setAEditar(c)}
                      >
                        Editar
                      </button>
                      <button
                        type="button"
                        className="btn btn-small"
                        aria-label={`Apagar ${c.designacao}`}
                        onClick={() => void apagar(c)}
                      >
                        Apagar
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {aEditar ? (
        <FormCertificacao
          key={aEditar === 'nova' ? 'nova' : aEditar.id}
          atual={aEditar === 'nova' ? null : aEditar}
          aoFechar={(guardou) => {
            setAEditar(null);
            if (guardou) setVersao((v) => v + 1);
          }}
          avisar={avisar}
        />
      ) : (
        <div>
          <button type="button" className="btn btn-primary" onClick={() => setAEditar('nova')}>
            Acrescentar certificação
          </button>
        </div>
      )}
    </section>
  );
}

function FormCertificacao({
  atual,
  aoFechar,
  avisar,
}: {
  atual: Certificacao | null;
  aoFechar(guardou: boolean): void;
  avisar(msg: string): void;
}) {
  const id = useId();
  const inicial = atual ?? VAZIA;
  const [tipo, setTipo] = useState<TipoCertificacao>(inicial.tipo);
  const [designacao, setDesignacao] = useState(inicial.designacao);
  const [entidade, setEntidade] = useState(inicial.entidade ?? '');
  const [ano, setAno] = useState(inicial.ano?.toString() ?? '');
  const [validade, setValidade] = useState(inicial.validade ?? '');
  const [semValidade, setSemValidade] = useState(inicial.semValidade);
  const [identificador, setIdentificador] = useState(inicial.identificador ?? '');
  const [erro, setErro] = useState<string | null>(null);
  const [aGuardar, setAGuardar] = useState(false);
  const obtida = tipo === 'obtida';

  async function guardar(e: FormEvent) {
    e.preventDefault();
    setErro(null);
    if (!designacao.trim()) return setErro('Escreve a designação.');
    const n = ano.trim() ? Number(ano) : null;
    if (n !== null && (!Number.isInteger(n) || n < 1970 || n > 2100))
      return setErro('O ano tem de ser entre 1970 e 2100.');
    const dados: GuardarCertificacao = {
      tipo,
      designacao,
      entidade: entidade || null,
      ano: n,
      validade: obtida && !semValidade && validade ? validade : null,
      semValidade: obtida && semValidade,
      identificador: obtida && identificador ? identificador : null,
    };
    setAGuardar(true);
    try {
      if (atual) await api.alterarCertificacao(atual.id, dados);
      else await api.criarCertificacao(dados);
      avisar(atual ? 'Certificação alterada.' : 'Certificação registada.');
      aoFechar(true);
    } catch (er) {
      setErro(er instanceof ErroApi ? er.message : 'Não foi possível guardar.');
    } finally {
      setAGuardar(false);
    }
  }

  return (
    <form className="panel" onSubmit={(e) => void guardar(e)} aria-labelledby={`${id}-titulo`} noValidate>
      <h3 id={`${id}-titulo`}>{atual ? `Editar ${atual.designacao}` : 'Nova certificação'}</h3>
      <fieldset className="picks">
        <legend>Tipo</legend>
        {TipoCertificacao.options.map((t) => (
          <label key={t} className="pick pick-small">
            <input type="radio" name={`${id}-tipo`} checked={tipo === t} onChange={() => setTipo(t)} />
            {NOMES_TIPO_CERTIFICACAO[t]}
          </label>
        ))}
      </fieldset>
      <div className="form-row">
        <label className="filter" style={{ flex: '2 1 16rem' }}>
          Designação
          <input
            type="text"
            value={designacao}
            maxLength={200}
            required
            aria-invalid={erro && !designacao.trim() ? true : undefined}
            onChange={(e) => setDesignacao(e.target.value)}
          />
        </label>
        <label className="filter">
          Entidade
          <input type="text" value={entidade} maxLength={200} onChange={(e) => setEntidade(e.target.value)} />
        </label>
        <label className="filter">
          {obtida ? 'Ano de obtenção' : 'Ano previsto'}
          <input type="text" inputMode="numeric" value={ano} onChange={(e) => setAno(e.target.value)} />
        </label>
      </div>
      {obtida && (
        <div className="form-row">
          <label className="filter">
            Válida até
            <input
              type="date"
              value={semValidade ? '' : validade}
              disabled={semValidade}
              onChange={(e) => setValidade(e.target.value)}
            />
          </label>
          <label className="pick pick-small" style={{ alignSelf: 'end' }}>
            <input type="checkbox" checked={semValidade} onChange={(e) => setSemValidade(e.target.checked)} />
            Não expira
          </label>
          <label className="filter">
            Identificador
            <input
              type="text"
              value={identificador}
              maxLength={200}
              onChange={(e) => setIdentificador(e.target.value)}
            />
          </label>
        </div>
      )}
      {obtida && (
        <p className="sub">
          Sem validade e sem "Não expira", a certificação fica com a validade por confirmar.
        </p>
      )}
      {erro && (
        <p className="error" role="alert">
          {erro}
        </p>
      )}
      <div className="cell-actions">
        <button type="submit" className="btn btn-primary" disabled={aGuardar}>
          Guardar certificação
        </button>
        <button type="button" className="btn" onClick={() => aoFechar(false)}>
          Cancelar
        </button>
      </div>
    </form>
  );
}

// ================================================================ interesses, funções futuras e idiomas

function Interesses({ catalogo, avisar }: { catalogo: Catalogo; avisar(msg: string): void }) {
  const id = useId();
  const [dados, setDados] = useState<DadosDesenvolvimento | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [aGuardar, setAGuardar] = useState(false);

  useEffect(() => {
    api
      .desenvolvimento()
      .then(setDados)
      .catch((e: unknown) => setErro(e instanceof ErroApi ? e.message : 'Não foi possível carregar.'));
  }, []);

  // D-12: a lista de interesses é a das áreas do catálogo com competências ativas.
  const areas = catalogo.areas.filter(
    (a) => a.estado === 'ativa' && a.grupos.some((g) => g.competencias.some((c) => c.estado === 'ativa')),
  );
  const idiomas = [
    ...new Map(
      catalogo.areas
        .flatMap((a) => a.grupos.flatMap((g) => g.competencias))
        .filter((c) => c.estado === 'ativa' && c.tipoEscala === 'cefr')
        .map((c) => [c.id, c]),
    ).values(),
  ];

  if (!dados)
    return erro ? (
      <p className="error" role="alert">
        {erro}
      </p>
    ) : null;

  const interesse = (areaId: string): InteresseArea =>
    dados.interesses.find((i) => i.areaCompetenciaId === areaId) ?? {
      areaCompetenciaId: areaId,
      querDesenvolver: false,
      prioritario: false,
      podePartilhar: false,
    };
  const mudarInteresse = (areaId: string, m: Partial<InteresseArea>) => {
    const novo = { ...interesse(areaId), ...m };
    if (!novo.querDesenvolver) novo.prioritario = false;
    const resto = dados.interesses.filter((i) => i.areaCompetenciaId !== areaId);
    setDados({ ...dados, interesses: novo.querDesenvolver || novo.podePartilhar ? [...resto, novo] : resto });
  };
  const idioma = (cid: string) =>
    dados.idiomas.find((i) => i.competenciaId === cid) ?? {
      competenciaId: cid,
      materna: false,
      usoProfissional: false,
    };
  const mudarIdioma = (cid: string, m: { materna?: boolean; usoProfissional?: boolean }) => {
    const novo = { ...idioma(cid), ...m };
    const resto = dados.idiomas.filter((i) => i.competenciaId !== cid);
    setDados({ ...dados, idiomas: novo.materna || novo.usoProfissional ? [...resto, novo] : resto });
  };

  async function guardar(e: FormEvent) {
    e.preventDefault();
    setErro(null);
    setAGuardar(true);
    try {
      setDados(await api.guardarDesenvolvimento(dados!));
      avisar('Interesses guardados.');
    } catch (er) {
      setErro(er instanceof ErroApi ? er.message : 'Não foi possível guardar.');
    } finally {
      setAGuardar(false);
    }
  }

  return (
    <form
      className="stack stack-sm"
      onSubmit={(e) => void guardar(e)}
      aria-labelledby={`${id}-titulo`}
      noValidate
    >
      <h2 className="section-title" id={`${id}-titulo`}>
        Interesses e desenvolvimento
      </h2>
      <p className="sub">
        O que gostavas de desenvolver serve os planos de formação e só o veem tu, a tua cadeia de chefias e o
        gestor de competências. Quem se oferece para dar formação ou mentoria aparece em "Formação e
        mentoria", para toda a área.
      </p>
      <div
        className="table-wrap"
        role="region"
        aria-label="Interesses por área (desliza para o lado)"
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
        tabIndex={0}
      >
        <table className="table tabela-cartoes">
          <caption className="sr-only">Interesses por área do catálogo</caption>
          <thead>
            <tr>
              <th scope="col">Área</th>
              <th scope="col">Quero desenvolver</th>
              <th scope="col">Prioridade nos próximos 12 meses</th>
              <th scope="col">Posso dar formação ou mentoria</th>
            </tr>
          </thead>
          <tbody>
            {areas.map((a) => {
              const i = interesse(a.id);
              return (
                <tr key={a.id}>
                  <th scope="row" style={{ fontWeight: 400 }}>
                    {a.nome}
                  </th>
                  <td data-rotulo="Quero desenvolver">
                    <input
                      type="checkbox"
                      aria-label={`Quero desenvolver ${a.nome}`}
                      checked={i.querDesenvolver}
                      onChange={(e) => mudarInteresse(a.id, { querDesenvolver: e.target.checked })}
                    />
                  </td>
                  <td data-rotulo="Prioridade (12 meses)">
                    <input
                      type="checkbox"
                      aria-label={`Prioridade nos próximos 12 meses: ${a.nome}`}
                      checked={i.prioritario}
                      disabled={!i.querDesenvolver}
                      onChange={(e) => mudarInteresse(a.id, { prioritario: e.target.checked })}
                    />
                  </td>
                  <td data-rotulo="Posso ensinar">
                    <input
                      type="checkbox"
                      aria-label={`Posso dar formação ou mentoria em ${a.nome}`}
                      checked={i.podePartilhar}
                      onChange={(e) => mudarInteresse(a.id, { podePartilhar: e.target.checked })}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <fieldset className="picks">
        <legend>Funções que gostavas de ter no futuro</legend>
        {catalogo.funcoes
          .filter((f) => f.estado === 'ativa')
          .map((f) => (
            <label key={f.id} className="pick pick-small">
              <input
                type="checkbox"
                checked={dados.funcoesFuturasIds.includes(f.id)}
                onChange={(e) =>
                  setDados({
                    ...dados,
                    funcoesFuturasIds: e.target.checked
                      ? [...dados.funcoesFuturasIds, f.id]
                      : dados.funcoesFuturasIds.filter((x) => x !== f.id),
                  })
                }
              />
              {f.nome}
            </label>
          ))}
      </fieldset>

      {idiomas.length > 0 && (
        <fieldset className="picks">
          <legend>Idiomas: língua materna e uso profissional</legend>
          <p className="sub" style={{ width: '100%', margin: 0 }}>
            O nível de cada idioma (A1 a C2) responde-se no questionário, na área Idiomas.
          </p>
          {idiomas.map((c) => {
            const i = idioma(c.id);
            return (
              <div key={c.id} className="pick-row" role="group" aria-label={c.nome}>
                <strong style={{ minWidth: '7rem', fontWeight: 500 }}>{c.nome}</strong>
                <label className="pick pick-small">
                  <input
                    type="checkbox"
                    checked={i.materna}
                    onChange={(e) => mudarIdioma(c.id, { materna: e.target.checked })}
                  />
                  Língua materna
                </label>
                <label className="pick pick-small">
                  <input
                    type="checkbox"
                    checked={i.usoProfissional}
                    onChange={(e) => mudarIdioma(c.id, { usoProfissional: e.target.checked })}
                  />
                  Uso profissional
                </label>
              </div>
            );
          })}
        </fieldset>
      )}
      {erro && (
        <p className="error" role="alert">
          {erro}
        </p>
      )}
      <div>
        <button type="submit" className="btn btn-primary" disabled={aGuardar}>
          Guardar interesses
        </button>
      </div>
    </form>
  );
}

// ================================================================ propostas (RF25)

function Propostas({ avisar }: Props) {
  const id = useId();
  const [lista, setLista] = useState<MinhaProposta[] | null>(null);
  const [versao, setVersao] = useState(0);

  useEffect(() => {
    api
      .minhasPropostas()
      .then((r) => setLista(r.propostas))
      .catch(() => setLista([]));
  }, [versao]);

  return (
    <section className="stack stack-sm" aria-labelledby={`${id}-titulo`}>
      <h2 className="section-title" id={`${id}-titulo`}>
        Outros conhecimentos
      </h2>
      <ProporOutras areaCompetenciaId={null} avisar={avisar} aoPropor={() => setVersao((v) => v + 1)} />
      {lista && lista.length > 0 && (
        <div
          className="table-wrap"
          role="region"
          aria-label="As tuas propostas (desliza para o lado)"
          // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
          tabIndex={0}
        >
          <table className="table tabela-cartoes">
            <caption className="sr-only">As tuas propostas de competências</caption>
            <thead>
              <tr>
                <th scope="col">Proposta</th>
                <th scope="col">Enviada</th>
                <th scope="col">Decisão</th>
              </tr>
            </thead>
            <tbody>
              {lista.map((p) => (
                <tr key={p.id}>
                  <td>
                    {p.texto}
                    {p.area && <div className="sub">{p.area}</div>}
                  </td>
                  <td data-rotulo="Enviada">{dataCurta(p.criadaEm)}</td>
                  <td data-rotulo="Decisão">
                    <span
                      className={
                        p.estado === 'pendente'
                          ? 'tag tag-line'
                          : p.estado === 'rejeitada'
                            ? 'tag tag-warn'
                            : 'tag'
                      }
                    >
                      {NOMES_ESTADO_PROPOSTA[p.estado]}
                    </span>
                    {p.motivo && <div className="sub">{p.motivo}</div>}
                    {p.competencia?.areaCompetenciaId && (
                      <div className="sub">
                        {p.competencia.nome}:{' '}
                        <a href={`#/perfil/${p.competencia.areaCompetenciaId}`}>indicar o nível</a>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
