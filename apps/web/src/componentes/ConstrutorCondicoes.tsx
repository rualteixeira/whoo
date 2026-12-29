import { NIVEIS, NIVEIS_CEFR, type Catalogo, type CompetenciaNoGrupo, type Condicao } from '@whoo/contracts';

export interface AlternativaEditada {
  competenciaId: string;
  minimo: string;
}
export type CondicaoEditada = AlternativaEditada[];

export const ALTERNATIVA_VAZIA: AlternativaEditada = { competenciaId: '', minimo: '' };
export const CONDICOES_INICIAIS: CondicaoEditada[] = [[ALTERNATIVA_VAZIA]];

interface OpcaoCompetencia {
  area: string;
  competencias: CompetenciaNoGrupo[];
}

/** Competências ativas por área; uma competência em várias áreas aparece uma só vez (RF26). */
export function opcoesDe(c: Catalogo): OpcaoCompetencia[] {
  const vistas = new Set<string>();
  return c.areas
    .filter((a) => a.estado === 'ativa')
    .map((a) => ({
      area: a.nome,
      competencias: a.grupos
        .filter((g) => g.estado === 'ativa')
        .flatMap((g) => g.competencias)
        .filter((k) => k.estado === 'ativa' && !vistas.has(k.id) && vistas.add(k.id)),
    }))
    .filter((o) => o.competencias.length);
}

export const competenciasDe = (c: Catalogo | null) =>
  new Map((c ? opcoesDe(c) : []).flatMap((o) => o.competencias.map((k) => [k.id, k])));

/** Só as alternativas completas; uma condição vazia não conta. */
export function condicoesProntas(
  condicoes: CondicaoEditada[],
  competencias: Map<string, CompetenciaNoGrupo>,
): Condicao[] {
  return condicoes
    .map((alts) => ({
      alternativas: alts
        .filter((a) => a.competenciaId && competencias.has(a.competenciaId))
        .map((a) =>
          competencias.get(a.competenciaId)!.tipoEscala === 'cefr'
            ? {
                competenciaId: a.competenciaId,
                minimo: { tipo: 'cefr' as const, cefr: (a.minimo || 'A1') as (typeof NIVEIS_CEFR)[number] },
              }
            : {
                competenciaId: a.competenciaId,
                minimo: { tipo: 'nivel' as const, nivel: Number(a.minimo || '0') },
              },
        ),
    }))
    .filter((c) => c.alternativas.length);
}

interface Props {
  catalogo: Catalogo;
  condicoes: CondicaoEditada[];
  aoMudar(c: CondicaoEditada[]): void;
}

/** RF07 e RF11: condições E, cada uma com alternativas OU e um mínimo por competência. */
export function ConstrutorCondicoes({ catalogo, condicoes, aoMudar }: Props) {
  const opcoes = opcoesDe(catalogo);
  const competencias = competenciasDe(catalogo);

  const mudarAlternativa = (ci: number, ai: number, a: Partial<AlternativaEditada>) =>
    aoMudar(condicoes.map((c, i) => (i === ci ? c.map((x, j) => (j === ai ? { ...x, ...a } : x)) : c)));
  const retirarAlternativa = (ci: number, ai: number) => {
    const resto = condicoes
      .map((c, i) => (i === ci ? c.filter((_, j) => j !== ai) : c))
      .filter((c) => c.length);
    aoMudar(resto.length ? resto : CONDICOES_INICIAIS);
  };

  return (
    <>
      {condicoes.map((alts, ci) => (
        <fieldset key={ci} className="condicao">
          <legend>{ci === 0 ? 'Condição 1' : `E condição ${ci + 1}`}</legend>
          {alts.map((a, ai) => {
            const k = competencias.get(a.competenciaId);
            return (
              <div key={ai} className="toolbar condicao-linha">
                {ai > 0 && (
                  <span className="condicao-ou" aria-hidden="true">
                    ou
                  </span>
                )}
                <label className="filter search">
                  {ai === 0 ? 'Competência' : 'Ou competência'}
                  <select
                    value={a.competenciaId}
                    onChange={(e) => mudarAlternativa(ci, ai, { competenciaId: e.target.value, minimo: '' })}
                  >
                    <option value="">Escolhe uma competência</option>
                    {opcoes.map((o) => (
                      <optgroup key={o.area} label={o.area}>
                        {o.competencias.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.nome}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                </label>
                <label className="filter">
                  Mínimo
                  <select
                    value={a.minimo}
                    disabled={!k}
                    onChange={(e) => mudarAlternativa(ci, ai, { minimo: e.target.value })}
                  >
                    {k?.tipoEscala === 'cefr'
                      ? NIVEIS_CEFR.map((n, i) => (
                          <option key={n} value={i === 0 ? '' : n}>
                            {n === 'C2' ? 'C2' : `${n} ou mais`}
                          </option>
                        ))
                      : NIVEIS.map((n) => (
                          <option key={n} value={n === 0 ? '' : String(n)}>
                            {n === 0 ? 'Qualquer nível' : n === 4 ? '4' : `${n} ou mais`}
                          </option>
                        ))}
                  </select>
                </label>
                {(alts.length > 1 || condicoes.length > 1 || a.competenciaId) && (
                  <button
                    type="button"
                    className="btn btn-small"
                    aria-label={`Retirar ${k?.nome ?? 'esta competência'}`}
                    onClick={() => retirarAlternativa(ci, ai)}
                  >
                    Retirar
                  </button>
                )}
              </div>
            );
          })}
          {alts.length < 10 && (
            <div>
              <button
                type="button"
                className="btn btn-small"
                onClick={() => aoMudar(condicoes.map((c, i) => (i === ci ? [...c, ALTERNATIVA_VAZIA] : c)))}
              >
                Acrescentar alternativa (ou)
              </button>
            </div>
          )}
        </fieldset>
      ))}
      {condicoes.length < 20 && (
        <div>
          <button type="button" className="btn" onClick={() => aoMudar([...condicoes, [ALTERNATIVA_VAZIA]])}>
            Acrescentar condição (e)
          </button>
        </div>
      )}
    </>
  );
}
