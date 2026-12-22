import {
  ErroApi,
  type AreaCompetencia,
  type Catalogo,
  type CompetenciaNoGrupo,
  type Grupo,
} from '@whoo/contracts';
import { useCallback, useEffect, useId, useState, type FormEvent } from 'react';
import { api } from '../../api.ts';

interface Props {
  avisar(msg: string): void;
}

/** RF06: o gestor de competências cria, renomeia, funde e descontinua sem perder histórico. */
export function GestaoCatalogo({ avisar }: Props) {
  const [catalogo, setCatalogo] = useState<Catalogo | null>(null);
  const [areaId, setAreaId] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  const recarregar = useCallback(
    () =>
      api
        .catalogo({ incluirInativos: true })
        .then((c) => {
          setCatalogo(c);
          setAreaId((atual) => atual ?? c.areas.find((a) => a.estado === 'ativa')?.id ?? null);
        })
        .catch(() => setErro('Não foi possível carregar o catálogo.')),
    [],
  );
  useEffect(() => {
    void recarregar();
  }, [recarregar]);

  /** Corre uma ação, avisa e recarrega. Os erros da API (409, 400) aparecem no aviso. */
  const agir = useCallback(
    async (acao: () => Promise<unknown>, sucesso: string) => {
      try {
        await acao();
        avisar(`${sucesso} Ficou na auditoria.`);
        await recarregar();
        return true;
      } catch (e) {
        avisar(e instanceof ErroApi ? e.message : 'Não foi possível guardar.');
        return false;
      }
    },
    [avisar, recarregar],
  );

  if (erro)
    return (
      <div className="page">
        <p className="error" role="alert">
          {erro}
        </p>
      </div>
    );
  if (!catalogo) return <p className="sub">A carregar…</p>;

  const ativas = catalogo.areas.filter((a) => a.estado === 'ativa');
  const inativas = catalogo.areas.filter((a) => a.estado !== 'ativa');
  const area = catalogo.areas.find((a) => a.id === areaId) ?? null;
  const unicas = new Map(
    catalogo.areas.flatMap((a) => a.grupos.flatMap((g) => g.competencias)).map((c) => [c.id, c]),
  );
  const totalAtivas = [...unicas.values()].filter((c) => c.estado === 'ativa').length;

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Catálogo</h1>
          <p>
            Áreas, grupos e competências. O questionário é gerado daqui: o que mudares aparece logo no perfil
            de todos.
          </p>
        </div>
      </div>
      <p className="sub">
        {ativas.length} áreas ativas e {totalAtivas} competências ativas (cada competência conta uma vez,
        mesmo que esteja em várias áreas).
      </p>

      <ul className="rail cat-rail-wrap" aria-label="Áreas de competência">
        {ativas.map((a) => (
          <li key={a.id}>
            <button
              type="button"
              className="rail-tile"
              aria-pressed={a.id === areaId}
              onClick={() => setAreaId(a.id)}
            >
              <span className="rail-name">
                {a.codigo} · {a.formulario ?? 'sem formulário'}
              </span>
              <span className="rail-meta" style={{ fontSize: 14, color: 'var(--ink)' }}>
                {a.nome}
              </span>
            </button>
          </li>
        ))}
      </ul>

      {area && area.estado === 'ativa' && (
        <EditorArea
          key={area.id}
          area={area}
          catalogo={catalogo}
          agir={agir}
          aoSair={() => setAreaId(null)}
        />
      )}

      <NovaArea agir={agir} />

      {inativas.length > 0 && (
        <details className="panel">
          <summary>Áreas descontinuadas ({inativas.length})</summary>
          <ul className="lista-simples">
            {inativas.map((a) => (
              <li key={a.id}>
                {a.codigo} · {a.nome}
                {a.fundidaEm &&
                  ` (fundida em ${catalogo.areas.find((x) => x.id === a.fundidaEm)?.nome ?? '?'})`}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

type Agir = (acao: () => Promise<unknown>, sucesso: string) => Promise<boolean>;

function NovaArea({ agir }: { agir: Agir }) {
  const id = useId();
  const [codigo, setCodigo] = useState('');
  const [nome, setNome] = useState('');
  const [formulario, setFormulario] = useState('');
  const [temFiltro, setTemFiltro] = useState(true);

  async function criar(e: FormEvent) {
    e.preventDefault();
    const ok = await agir(
      () =>
        api.criarArea({
          codigo: codigo.trim(),
          nome: nome.trim(),
          formulario: formulario.trim() || null,
          temFiltro,
        }),
      `Área ${nome.trim()} criada.`,
    );
    if (ok) {
      setCodigo('');
      setNome('');
      setFormulario('');
    }
  }

  return (
    <form className="panel" onSubmit={(e) => void criar(e)} aria-labelledby={`${id}-t`}>
      <h2 id={`${id}-t`}>Nova área de competência</h2>
      <div className="form-row">
        <label className="filter">
          Código
          <input
            type="text"
            required
            value={codigo}
            onChange={(e) => setCodigo(e.target.value)}
            pattern="[0-9A-Za-z]{1,10}"
          />
        </label>
        <label className="filter">
          Nome
          <input type="text" required value={nome} onChange={(e) => setNome(e.target.value)} />
        </label>
        <label className="filter">
          Formulário de origem
          <input
            type="text"
            value={formulario}
            onChange={(e) => setFormulario(e.target.value)}
            placeholder="Opcional"
          />
        </label>
      </div>
      <label className="check-inline check-quebra">
        <input type="checkbox" checked={temFiltro} onChange={(e) => setTemFiltro(e.target.checked)} />
        Começa com a pergunta «Tens experiência nesta área?»
      </label>
      <div>
        <button type="submit" className="btn btn-primary">
          Criar área
        </button>
      </div>
    </form>
  );
}

function EditorArea({
  area,
  catalogo,
  agir,
  aoSair,
}: {
  area: AreaCompetencia;
  catalogo: Catalogo;
  agir: Agir;
  aoSair(): void;
}) {
  const id = useId();
  const [nome, setNome] = useState(area.nome);
  const [destino, setDestino] = useState('');
  const [novoGrupo, setNovoGrupo] = useState('');
  const outras = catalogo.areas.filter((a) => a.estado === 'ativa' && a.id !== area.id);

  return (
    <section className="panel" aria-labelledby={`${id}-t`}>
      <h2 id={`${id}-t`}>
        {area.codigo} · {area.nome}
      </h2>
      <form
        className="cell-actions"
        onSubmit={(e) => {
          e.preventDefault();
          void agir(() => api.alterarArea(area.id, { nome: nome.trim() }), 'Área renomeada.');
        }}
      >
        <label className="filter" style={{ flex: '1 1 240px' }}>
          Nome da área
          <input type="text" value={nome} onChange={(e) => setNome(e.target.value)} required />
        </label>
        <button type="submit" className="btn btn-small" disabled={nome.trim() === area.nome}>
          Renomear
        </button>
      </form>
      <label className="check-inline check-quebra">
        <input
          type="checkbox"
          checked={area.temFiltro}
          onChange={(e) =>
            void agir(
              () => api.alterarArea(area.id, { temFiltro: e.target.checked }),
              e.target.checked
                ? 'A área passa a ter pergunta de filtro.'
                : 'A área deixa de ter pergunta de filtro.',
            )
          }
        />
        Pergunta de filtro («Tens experiência nesta área?»)
      </label>

      {area.grupos.map((g) => (
        <EditorGrupo key={g.id} grupo={g} catalogo={catalogo} agir={agir} />
      ))}

      <form
        className="cell-actions"
        onSubmit={(e) => {
          e.preventDefault();
          void agir(
            () => api.criarGrupo({ areaCompetenciaId: area.id, nome: novoGrupo.trim() }),
            'Grupo criado.',
          ).then((ok) => ok && setNovoGrupo(''));
        }}
      >
        <label className="filter" style={{ flex: '1 1 240px' }}>
          Novo grupo (pergunta do questionário)
          <input type="text" value={novoGrupo} onChange={(e) => setNovoGrupo(e.target.value)} required />
        </label>
        <button type="submit" className="btn btn-small">
          Criar grupo
        </button>
      </form>

      <div className="cell-actions">
        <label className="filter">
          Fundir esta área em
          <select value={destino} onChange={(e) => setDestino(e.target.value)}>
            <option value="">Escolhe uma área</option>
            {outras.map((a) => (
              <option key={a.id} value={a.id}>
                {a.codigo} · {a.nome}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className="btn btn-small"
          disabled={!destino}
          onClick={() => {
            if (!window.confirm('Os grupos passam para a outra área e esta fica descontinuada. Continuar?'))
              return;
            void agir(() => api.fundirArea(area.id, destino), 'Áreas fundidas.').then((ok) => ok && aoSair());
          }}
        >
          Fundir
        </button>
        <button
          type="button"
          className="btn btn-small"
          onClick={() => {
            if (!window.confirm('A área sai do questionário. As respostas ficam guardadas. Continuar?'))
              return;
            void agir(() => api.descontinuarArea(area.id), 'Área descontinuada.').then(
              (ok) => ok && aoSair(),
            );
          }}
        >
          Descontinuar área
        </button>
      </div>
    </section>
  );
}

function EditorGrupo({ grupo, catalogo, agir }: { grupo: Grupo; catalogo: Catalogo; agir: Agir }) {
  const id = useId();
  const [nome, setNome] = useState(grupo.nome);
  const [nova, setNova] = useState('');
  const [tipo, setTipo] = useState(catalogo.tipos[0]?.codigo ?? '');
  const [escalaId, setEscalaId] = useState(catalogo.escalas[0]?.id ?? '');
  const [existente, setExistente] = useState('');
  const noGrupo = new Set(grupo.competencias.map((c) => c.id));
  const disponiveis = [
    ...new Map(
      catalogo.areas
        .flatMap((a) => a.grupos.flatMap((g) => g.competencias))
        .filter((c) => c.estado === 'ativa' && !noGrupo.has(c.id))
        .map((c) => [c.id, c]),
    ).values(),
  ].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-PT'));

  return (
    <fieldset className="grupo-editor" aria-labelledby={`${id}-t`}>
      <legend id={`${id}-t`} className="grupo-titulo">
        {grupo.nome}
      </legend>
      <form
        className="cell-actions"
        onSubmit={(e) => {
          e.preventDefault();
          void agir(() => api.alterarGrupo(grupo.id, { nome: nome.trim() }), 'Grupo renomeado.');
        }}
      >
        <label className="filter" style={{ flex: '1 1 240px' }}>
          Nome do grupo
          <input type="text" value={nome} onChange={(e) => setNome(e.target.value)} required />
        </label>
        <button type="submit" className="btn btn-small" disabled={nome.trim() === grupo.nome}>
          Renomear grupo
        </button>
      </form>

      <ul className="lista-competencias">
        {grupo.competencias.map((c) => (
          <EditorCompetencia key={c.id} c={c} grupoId={grupo.id} catalogo={catalogo} agir={agir} />
        ))}
      </ul>

      <form
        className="cell-actions"
        onSubmit={(e) => {
          e.preventDefault();
          void agir(
            () => api.criarCompetencia({ nome: nova.trim(), tipo, escalaId, grupoId: grupo.id }),
            `${nova.trim()} acrescentada.`,
          ).then((ok) => ok && setNova(''));
        }}
      >
        <label className="filter" style={{ flex: '1 1 200px' }}>
          Nova competência
          <input type="text" value={nova} onChange={(e) => setNova(e.target.value)} required />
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
            {catalogo.escalas.map((x) => (
              <option key={x.id} value={x.id}>
                {x.nome}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className="btn btn-small">
          Acrescentar
        </button>
      </form>

      {disponiveis.length > 0 && (
        <div className="cell-actions">
          <label className="filter" style={{ flex: '1 1 240px' }}>
            Acrescentar uma competência que já existe noutra área
            <select value={existente} onChange={(e) => setExistente(e.target.value)}>
              <option value="">Escolhe uma competência</option>
              {disponiveis.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="btn btn-small"
            disabled={!existente}
            onClick={() =>
              void agir(
                () => api.acrescentarContexto(existente, grupo.id),
                'Competência acrescentada ao grupo.',
              ).then((ok) => ok && setExistente(''))
            }
          >
            Acrescentar ao grupo
          </button>
        </div>
      )}
    </fieldset>
  );
}

function EditorCompetencia({
  c,
  grupoId,
  catalogo,
  agir,
}: {
  c: CompetenciaNoGrupo;
  grupoId: string;
  catalogo: Catalogo;
  agir: Agir;
}) {
  const [editar, setEditar] = useState(false);
  const [nome, setNome] = useState(c.nome);
  const [destino, setDestino] = useState('');
  const tipo = catalogo.tipos.find((t) => t.codigo === c.tipo)?.nome ?? c.tipo;
  const candidatas = [
    ...new Map(
      catalogo.areas
        .flatMap((a) => a.grupos.flatMap((g) => g.competencias))
        .filter((x) => x.estado === 'ativa' && x.id !== c.id && x.escalaId === c.escalaId)
        .map((x) => [x.id, x]),
    ).values(),
  ].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-PT'));

  return (
    <li className="competencia-editor">
      <div className="item-cabecalho">
        <strong>{c.nome}</strong>
        <span className="tag tag-line">{tipo}</span>
        {c.tipoEscala === 'cefr' && <span className="tag tag-sky">A1 a C2</span>}
        {c.numeroAreas > 1 && <span className="tag tag-line">Em {c.numeroAreas} áreas</span>}
        {c.estado !== 'ativa' && <span className="tag tag-warn">Descontinuada</span>}
      </div>
      {c.estado === 'ativa' && (
        <div className="cell-actions">
          <button
            type="button"
            className="btn btn-small"
            aria-expanded={editar}
            onClick={() => setEditar(!editar)}
          >
            Gerir<span className="sr-only"> {c.nome}</span>
          </button>
        </div>
      )}
      {editar && (
        <div className="stack stack-sm">
          <form
            className="cell-actions"
            onSubmit={(e) => {
              e.preventDefault();
              void agir(() => api.alterarCompetencia(c.id, { nome: nome.trim() }), 'Competência renomeada.');
            }}
          >
            <label className="filter" style={{ flex: '1 1 200px' }}>
              Nome
              <input type="text" value={nome} onChange={(e) => setNome(e.target.value)} required />
            </label>
            <button type="submit" className="btn btn-small" disabled={nome.trim() === c.nome}>
              Renomear
            </button>
          </form>
          <div className="cell-actions">
            <label className="filter">
              Fundir em
              <select value={destino} onChange={(e) => setDestino(e.target.value)}>
                <option value="">Escolhe a competência que fica</option>
                {candidatas.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.nome}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="btn btn-small"
              disabled={!destino}
              onClick={() => {
                if (
                  !window.confirm(
                    `${c.nome} passa a contar como a competência escolhida. O histórico das duas junta-se. Continuar?`,
                  )
                )
                  return;
                void agir(() => api.fundirCompetencia(c.id, destino), 'Competências fundidas.');
              }}
            >
              Fundir
            </button>
            <button
              type="button"
              className="btn btn-small"
              onClick={() =>
                void agir(() => api.retirarContexto(c.id, grupoId), `${c.nome} retirada deste grupo.`)
              }
            >
              Retirar deste grupo
            </button>
            <button
              type="button"
              className="btn btn-small"
              onClick={() => {
                if (
                  !window.confirm(`${c.nome} sai do questionário. As respostas ficam guardadas. Continuar?`)
                )
                  return;
                void agir(() => api.descontinuarCompetencia(c.id), `${c.nome} descontinuada.`);
              }}
            >
              Descontinuar
            </button>
          </div>
        </div>
      )}
    </li>
  );
}
