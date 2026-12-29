import {
  ErroApi,
  NOMES_CAMPO_PROPOSTA,
  NOMES_ESTADO_PROPOSTA,
  type Catalogo,
  type DecidirProposta,
  type ListaPropostas,
  type PropostaAgrupada,
} from '@whoo/contracts';
import { useEffect, useId, useState, type FormEvent } from 'react';
import { api } from '../../api.ts';
import { dataCurta } from '../../formato.ts';

interface Props {
  avisar(msg: string): void;
}

/** RF25: o gestor de competências aprova, junta a uma existente ou rejeita as propostas. */
export function Propostas({ avisar }: Props) {
  const [lista, setLista] = useState<ListaPropostas | null>(null);
  const [catalogo, setCatalogo] = useState<Catalogo | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [versao, setVersao] = useState(0);

  useEffect(() => {
    Promise.all([api.propostas(), api.catalogo()])
      .then(([l, c]) => {
        setLista(l);
        setCatalogo(c);
      })
      .catch((e: unknown) => setErro(e instanceof ErroApi ? e.message : 'Não foi possível carregar.'));
  }, [versao]);

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Propostas de competências</h1>
          <p>
            O que os colaboradores escreveram em "outras ferramentas" e "outros conhecimentos". As iguais
            aparecem juntas e decidem-se de uma vez.
          </p>
        </div>
      </div>
      {erro && (
        <p className="error" role="alert">
          {erro}
        </p>
      )}
      {!lista && !erro && <p className="sub">A carregar…</p>}
      {lista && catalogo && (
        <>
          <p className="sub" role="status">
            {lista.pendentes.length === 0
              ? 'Nada por decidir.'
              : lista.pendentes.length === 1
                ? '1 proposta por decidir.'
                : `${lista.pendentes.length} propostas por decidir.`}
          </p>
          {lista.pendentes.map((p) => (
            <Pendente
              key={p.textoNormalizado}
              proposta={p}
              catalogo={catalogo}
              aoDecidir={(msg) => {
                avisar(msg);
                setVersao((v) => v + 1);
              }}
            />
          ))}
          {lista.decididas.length > 0 && (
            <>
              <h2 className="section-title">Decididas recentemente</h2>
              <div
                className="table-wrap"
                role="region"
                aria-label="Propostas decididas (desliza para o lado)"
                // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
                tabIndex={0}
              >
                <table className="table tabela-cartoes">
                  <caption className="sr-only">Propostas decididas</caption>
                  <thead>
                    <tr>
                      <th scope="col">Proposta</th>
                      <th scope="col">Decisão</th>
                      <th scope="col">Data</th>
                    </tr>
                  </thead>
                  <tbody>
                    {lista.decididas.map((d) => (
                      <tr key={`${d.textoNormalizado}-${d.decididaEm}`}>
                        <td>
                          {d.texto}
                          <div className="sub">{d.pessoas === 1 ? '1 pessoa' : `${d.pessoas} pessoas`}</div>
                        </td>
                        <td data-rotulo="Decisão">
                          {NOMES_ESTADO_PROPOSTA[d.estado]}
                          {d.competencia && <div className="sub">{d.competencia.nome}</div>}
                          {d.motivo && <div className="sub">{d.motivo}</div>}
                        </td>
                        <td data-rotulo="Data">{d.decididaEm ? dataCurta(d.decididaEm) : ''}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}

type Decisao = 'aprovar' | 'fundir' | 'rejeitar';

function Pendente({
  proposta: p,
  catalogo,
  aoDecidir,
}: {
  proposta: PropostaAgrupada;
  catalogo: Catalogo;
  aoDecidir(msg: string): void;
}) {
  const id = useId();
  const [decisao, setDecisao] = useState<Decisao>('aprovar');
  const [nome, setNome] = useState(p.texto);
  const [tipo, setTipo] = useState(p.campos.includes('outras_ferramentas') ? 'ferramenta' : 'conhecimento');
  const escalas = catalogo.escalas;
  const [escalaId, setEscalaId] = useState(
    escalas.find((e) => e.tipo === 'nivel')?.id ?? escalas[0]?.id ?? '',
  );
  const grupos = catalogo.areas
    .filter((a) => a.estado === 'ativa')
    .flatMap((a) => a.grupos.filter((g) => g.estado === 'ativa').map((g) => ({ ...g, area: a })));
  // Sugere um grupo da área onde foi proposta.
  const [grupoId, setGrupoId] = useState(
    grupos.find((g) => p.areas.some((a) => a.areaCompetenciaId === g.area.id))?.id ?? '',
  );
  const competencias = [
    ...new Map(
      catalogo.areas
        .flatMap((a) => a.grupos.flatMap((g) => g.competencias))
        .filter((c) => c.estado === 'ativa')
        .map((c) => [c.id, c]),
    ).values(),
  ].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-PT'));
  const [competenciaId, setCompetenciaId] = useState('');
  const [motivo, setMotivo] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [aGuardar, setAGuardar] = useState(false);

  async function decidir(e: FormEvent) {
    e.preventDefault();
    setErro(null);
    const t = p.textoNormalizado;
    let d: DecidirProposta;
    if (decisao === 'aprovar') {
      if (!nome.trim() || !grupoId) return setErro('Indica o nome e o grupo.');
      d = { decisao, textoNormalizado: t, nome, tipo, escalaId, grupoId };
    } else if (decisao === 'fundir') {
      if (!competenciaId) return setErro('Escolhe a competência existente.');
      d = { decisao, textoNormalizado: t, competenciaId };
    } else {
      if (!motivo.trim()) return setErro('Escreve o motivo: quem propôs vai vê-lo.');
      d = { decisao, textoNormalizado: t, motivo };
    }
    setAGuardar(true);
    try {
      await api.decidirProposta(d);
      aoDecidir(
        decisao === 'aprovar'
          ? `«${nome.trim()}» entrou no catálogo.`
          : decisao === 'fundir'
            ? `«${p.texto}» junta a uma competência existente.`
            : `«${p.texto}» rejeitada.`,
      );
    } catch (er) {
      setErro(er instanceof ErroApi ? er.message : 'Não foi possível decidir.');
      setAGuardar(false);
    }
  }

  return (
    <form className="panel" onSubmit={(e) => void decidir(e)} aria-labelledby={`${id}-titulo`} noValidate>
      <h2 id={`${id}-titulo`}>{p.texto}</h2>
      <p className="sub">
        {p.pessoas === 1 ? '1 pessoa' : `${p.pessoas} pessoas`} ·{' '}
        {p.campos.map((c) => NOMES_CAMPO_PROPOSTA[c]).join(', ')}
        {p.areas.length > 0 && ` · ${p.areas.map((a) => a.nome).join(', ')}`} · desde{' '}
        {dataCurta(p.primeiraEm)}
      </p>
      <fieldset className="picks">
        <legend>Decisão</legend>
        {(
          [
            ['aprovar', 'Aprovar como competência nova'],
            ['fundir', 'Juntar a uma existente'],
            ['rejeitar', 'Rejeitar'],
          ] as const
        ).map(([v, rotulo]) => (
          <label key={v} className="pick pick-small">
            <input
              type="radio"
              name={`${id}-decisao`}
              checked={decisao === v}
              onChange={() => setDecisao(v)}
            />
            {rotulo}
          </label>
        ))}
      </fieldset>
      {decisao === 'aprovar' && (
        <div className="form-row">
          <label className="filter" style={{ flex: '2 1 14rem' }}>
            Nome
            <input type="text" value={nome} maxLength={200} onChange={(e) => setNome(e.target.value)} />
          </label>
          <label className="filter">
            Tipo
            <select value={tipo} onChange={(e) => setTipo(e.target.value)}>
              {catalogo.tipos.map((t) => (
                <option key={t.codigo} value={t.codigo}>
                  {t.nome}
                </option>
              ))}
            </select>
          </label>
          <label className="filter">
            Escala
            <select value={escalaId} onChange={(e) => setEscalaId(e.target.value)}>
              {escalas.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.nome}
                </option>
              ))}
            </select>
          </label>
          <label className="filter" style={{ flex: '2 1 14rem' }}>
            Grupo
            <select value={grupoId} onChange={(e) => setGrupoId(e.target.value)}>
              <option value="">Escolhe</option>
              {grupos.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.area.nome} › {g.nome}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      {decisao === 'fundir' && (
        <label className="filter">
          Competência existente
          <select value={competenciaId} onChange={(e) => setCompetenciaId(e.target.value)}>
            <option value="">Escolhe</option>
            {competencias.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nome}
              </option>
            ))}
          </select>
        </label>
      )}
      {decisao === 'rejeitar' && (
        <label className="filter" style={{ width: '100%' }}>
          Motivo (quem propôs vai vê-lo)
          <input type="text" value={motivo} maxLength={500} onChange={(e) => setMotivo(e.target.value)} />
        </label>
      )}
      {erro && (
        <p className="error" role="alert">
          {erro}
        </p>
      )}
      <div className="cell-actions">
        <button type="submit" className="btn btn-primary" disabled={aGuardar}>
          Decidir
          <span className="sr-only"> sobre {p.texto}</span>
        </button>
      </div>
    </form>
  );
}
