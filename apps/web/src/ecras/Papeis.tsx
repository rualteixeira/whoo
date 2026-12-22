import { ErroApi, NOMES_PAPEIS, Papel, type PessoaComPapeis, type UtilizadorAtual } from '@whoo/contracts';
import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.ts';

const PAPEIS = Papel.options;

export function Papeis({ utilizador, avisar }: { utilizador: UtilizadorAtual; avisar(msg: string): void }) {
  const [pessoas, setPessoas] = useState<PessoaComPapeis[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  const carregar = useCallback(() => {
    api
      .listarPessoasComPapeis()
      .then((r) => setPessoas(r.pessoas))
      .catch(() => setErro('Não foi possível carregar as pessoas.'));
  }, []);
  useEffect(carregar, [carregar]);

  async function alternar(p: PessoaComPapeis, papel: Papel) {
    const tem = p.papeis.includes(papel);
    try {
      if (tem) await api.retirarPapel(p.id, papel);
      else await api.atribuirPapel(p.id, papel);
      avisar(`${NOMES_PAPEIS[papel]} ${tem ? 'retirado a' : 'atribuído a'} ${p.nome}. Ficou na auditoria.`);
      carregar();
    } catch (e) {
      avisar(e instanceof ErroApi ? e.message : 'Não foi possível guardar.');
    }
  }

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Papéis</h1>
          <p>
            Quem é requisitante, gestor de recursos ou gestor de competências. Toda a gente é colaborador.
          </p>
        </div>
      </div>
      {erro && (
        <p className="error" role="alert">
          {erro}
        </p>
      )}
      {!pessoas && !erro && <p className="sub">A carregar…</p>}
      {pessoas && (
        <div className="table-wrap">
          <table className="table">
            <caption className="sr-only">Pessoas da área e os seus papéis</caption>
            <thead>
              <tr>
                <th scope="col">Pessoa</th>
                <th scope="col">Cargo</th>
                <th scope="col">Papéis</th>
              </tr>
            </thead>
            <tbody>
              {pessoas
                .filter((p) => p.estado === 'ativo')
                .map((p) => (
                  <tr key={p.id}>
                    <th scope="row" style={{ fontWeight: 400 }}>
                      {p.nome}
                    </th>
                    <td>{p.cargo ?? '—'}</td>
                    <td>
                      <div className="papeis-acoes">
                        {PAPEIS.map((papel) => {
                          const proprioAdmin =
                            p.id === utilizador.pessoaId && papel === 'gestor_competencias';
                          return (
                            <button
                              key={papel}
                              type="button"
                              className="vote"
                              aria-pressed={p.papeis.includes(papel)}
                              disabled={proprioAdmin}
                              title={
                                proprioAdmin ? 'Não podes retirar a ti próprio o papel de admin.' : undefined
                              }
                              onClick={() => void alternar(p, papel)}
                            >
                              {NOMES_PAPEIS[papel]}
                            </button>
                          );
                        })}
                      </div>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
