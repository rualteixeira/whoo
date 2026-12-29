import { CampoProposta, ErroApi, NOMES_CAMPO_PROPOSTA, type ResultadoPropostas } from '@whoo/contracts';
import { useId, useState } from 'react';
import { api } from '../api.ts';

interface Props {
  /** A área do questionário; null nos campos gerais. */
  areaCompetenciaId: string | null;
  avisar(msg: string): void;
  aoPropor?(): void;
}

const lista = (itens: string[]) => itens.map((t) => `«${t}»`).join(', ');

/** RF25: o que falta no catálogo vira uma proposta que o gestor de competências decide. */
export function ProporOutras({ areaCompetenciaId, avisar, aoPropor }: Props) {
  const id = useId();
  const [campo, setCampo] = useState<CampoProposta>('outras_ferramentas');
  const [texto, setTexto] = useState('');
  const [aEnviar, setAEnviar] = useState(false);
  const [resultado, setResultado] = useState<ResultadoPropostas | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  async function propor(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    if (!texto.trim()) {
      setErro('Escreve pelo menos uma.');
      return;
    }
    setAEnviar(true);
    try {
      const r = await api.proporCompetencias({ areaCompetenciaId, campo, texto });
      setResultado(r);
      setTexto('');
      if (r.criadas.length)
        avisar(r.criadas.length === 1 ? 'Proposta enviada.' : `${r.criadas.length} propostas enviadas.`);
      aoPropor?.();
    } catch (er) {
      setErro(er instanceof ErroApi ? er.message : 'Não foi possível enviar.');
    } finally {
      setAEnviar(false);
    }
  }

  return (
    <form className="callout" onSubmit={(e) => void propor(e)} aria-labelledby={`${id}-titulo`} noValidate>
      <h3 id={`${id}-titulo`}>Falta alguma coisa na lista?</h3>
      <p className="sub">
        Escreve as ferramentas ou conhecimentos que não encontraste, separados por vírgulas. O gestor de
        competências decide se entram no catálogo; depois indicas tu o nível.
      </p>
      <div className="form-row">
        <label className="filter">
          Tipo
          <select value={campo} onChange={(e) => setCampo(CampoProposta.parse(e.target.value))}>
            {CampoProposta.options.map((c) => (
              <option key={c} value={c}>
                {NOMES_CAMPO_PROPOSTA[c]}
              </option>
            ))}
          </select>
        </label>
        <label className="filter" style={{ flex: '1 1 16rem' }}>
          O que falta
          <input
            type="text"
            value={texto}
            maxLength={2000}
            aria-invalid={erro ? true : undefined}
            onChange={(e) => setTexto(e.target.value)}
          />
        </label>
      </div>
      {erro && (
        <p className="error" role="alert">
          {erro}
        </p>
      )}
      <div className="cell-actions">
        <button type="submit" className="btn" disabled={aEnviar}>
          Propor
        </button>
      </div>
      <div role="status" aria-live="polite">
        {resultado && (
          <>
            {resultado.criadas.length > 0 && (
              <p className="sub">Propostas enviadas: {lista(resultado.criadas)}.</p>
            )}
            {resultado.repetidas.length > 0 && (
              <p className="sub">Já tinhas proposto: {lista(resultado.repetidas)}.</p>
            )}
            {resultado.existentes.map((x) => (
              <p key={x.competenciaId} className="sub">
                «{x.texto}» já está no catálogo como {x.nome}.{' '}
                {x.areaCompetenciaId && <a href={`#/perfil/${x.areaCompetenciaId}`}>Responder</a>}
              </p>
            ))}
          </>
        )}
      </div>
    </form>
  );
}
