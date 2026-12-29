import { ErroApi, type ListaPartilha } from '@whoo/contracts';
import { useEffect, useState } from 'react';
import { api } from '../api.ts';

interface Props {
  /** Só quem pesquisa abre a ficha; os outros veem o nome (D-02). */
  podeAbrirFicha: boolean;
}

/** RF30: quem se ofereceu para dar formação ou mentoria, por área do catálogo. */
export function Partilha({ podeAbrirFicha }: Props) {
  const [lista, setLista] = useState<ListaPartilha | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [filtro, setFiltro] = useState('');

  useEffect(() => {
    api
      .partilha()
      .then(setLista)
      .catch((e: unknown) => setErro(e instanceof ErroApi ? e.message : 'Não foi possível carregar.'));
  }, []);

  const areas = lista?.areas.filter((a) => !filtro || a.areaCompetenciaId === filtro) ?? [];

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Formação e mentoria</h1>
          <p>
            Quem se ofereceu para ensinar, por área. Para te oferecer, vai a "Certificações e interesses".
          </p>
        </div>
      </div>
      {erro && (
        <p className="error" role="alert">
          {erro}
        </p>
      )}
      {!lista && !erro && <p className="sub">A carregar…</p>}
      {lista &&
        (lista.areas.length === 0 ? (
          <div className="empty-state">
            <strong>Ainda ninguém se ofereceu</strong>
            Sê o primeiro: marca as áreas onde podes dar formação ou mentoria em{' '}
            <a href="#/desenvolvimento">Certificações e interesses</a>.
          </div>
        ) : (
          <>
            <div className="form-row">
              <label className="filter">
                Área
                <select value={filtro} onChange={(e) => setFiltro(e.target.value)}>
                  <option value="">Todas</option>
                  {lista.areas.map((a) => (
                    <option key={a.areaCompetenciaId} value={a.areaCompetenciaId}>
                      {a.nome}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {areas.map((a) => (
              <section
                key={a.areaCompetenciaId}
                className="panel"
                aria-labelledby={`partilha-${a.areaCompetenciaId}`}
              >
                <h2 id={`partilha-${a.areaCompetenciaId}`}>{a.nome}</h2>
                <ul className="lista-simples">
                  {a.pessoas.map((p) => (
                    <li key={p.pessoaId}>
                      {podeAbrirFicha ? <a href={`#/pessoa/${p.pessoaId}`}>{p.nome}</a> : p.nome}
                      {p.cargo && <span className="sub"> · {p.cargo}</span>}
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </>
        ))}
    </div>
  );
}
