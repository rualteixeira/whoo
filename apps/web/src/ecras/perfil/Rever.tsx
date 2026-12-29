import { ErroApi, textoValor, type Revisao } from '@whoo/contracts';
import { useEffect, useState } from 'react';
import { api } from '../../api.ts';
import { dataCurta, ha } from '../../formato.ts';

interface Props {
  avisar(msg: string): void;
}

/**
 * RF17 e RF18: a revisão curta. Mostra só o que está desatualizado e o que foi pedido em
 * convites. Confirmar o que não mudou é um clique; alterar abre a área no questionário.
 */
export function Rever({ avisar }: Props) {
  const [revisao, setRevisao] = useState<Revisao | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [versao, setVersao] = useState(0);
  const [aConfirmar, setAConfirmar] = useState<string | null>(null);

  useEffect(() => {
    api
      .minhaRevisao()
      .then(setRevisao)
      .catch((e: unknown) =>
        setErro(e instanceof ErroApi ? e.message : 'Não foi possível carregar a revisão.'),
      );
  }, [versao]);

  async function confirmar(competenciaId: string, nome: string) {
    setAConfirmar(competenciaId);
    try {
      await api.confirmar(competenciaId);
      avisar(`${nome} confirmada.`);
      setVersao((v) => v + 1);
    } catch (e) {
      avisar(e instanceof ErroApi ? e.message : 'Não foi possível confirmar.');
    } finally {
      setAConfirmar(null);
    }
  }

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Rever competências</h1>
          <p>Só o que tem mais de 3 meses ou te foi pedido. Demora 2 minutos.</p>
        </div>
      </div>

      {erro && (
        <p className="error" role="alert">
          {erro}
        </p>
      )}
      {!revisao && !erro && <p className="sub">A carregar…</p>}

      {revisao && (
        <>
          {revisao.convites.map((c) => (
            <div key={c.criadaEm + c.assunto} className="callout-md note">
              <p>
                <strong>{c.assunto}.</strong>{' '}
                {c.porRever === 1 ? 'Falta rever 1 competência' : `Faltam rever ${c.porRever} competências`}{' '}
                (convite de {dataCurta(c.criadaEm)}).
              </p>
            </div>
          ))}

          <p className="sub" role="status">
            {revisao.competencias.length === 0
              ? 'Está tudo em dia.'
              : revisao.competencias.length === 1
                ? '1 competência para rever.'
                : `${revisao.competencias.length} competências para rever.`}
          </p>

          {revisao.competencias.length === 0 ? (
            <div className="empty-state">
              <strong>Está tudo em dia</strong>
              Não tens competências com mais de {revisao.limiarFrescuraMeses} meses nem convites por
              responder.
            </div>
          ) : (
            <div
              className="table-wrap"
              role="region"
              aria-label="Competências para rever (desliza para o lado)"
              // Uma região que desliza tem de receber foco pelo teclado (axe: scrollable-region-focusable).
              // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
              tabIndex={0}
            >
              <table className="table tabela-cartoes">
                <caption className="sr-only">Competências para rever</caption>
                <thead>
                  <tr>
                    <th scope="col">Competência</th>
                    <th scope="col">Nível atual</th>
                    <th scope="col">Confirmado</th>
                    <th scope="col">
                      <span className="sr-only">Ações</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {revisao.competencias.map((c) => (
                    <tr key={c.competenciaId}>
                      <td>
                        {c.nome}
                        <div className="sub">{c.area}</div>
                        <div className="chips">
                          {c.pedidaEmConvite && <span className="tag tag-sky">Pedida num convite</span>}
                          {c.desatualizada && <span className="tag tag-warn">Desatualizado</span>}
                        </div>
                      </td>
                      <td data-rotulo="Nível atual">{c.valor ? textoValor(c.valor) : 'Sem resposta'}</td>
                      <td data-rotulo="Confirmado">{c.confirmadaEm ? ha(c.confirmadaEm) : 'Nunca'}</td>
                      <td>
                        <div className="pick-row">
                          {c.valor && (
                            <button
                              type="button"
                              className="btn btn-small btn-primary"
                              disabled={aConfirmar !== null}
                              aria-label={`Confirmar ${c.nome}`}
                              onClick={() => void confirmar(c.competenciaId, c.nome)}
                            >
                              Confirmar
                            </button>
                          )}
                          <a
                            className="btn btn-small"
                            href={`#/perfil/${c.areaCompetenciaId}`}
                            aria-label={`${c.valor ? 'Alterar' : 'Responder'} ${c.nome}`}
                          >
                            {c.valor ? 'Alterar' : 'Responder'}
                          </a>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="sub">
            Confirmar guarda a data de hoje sem mudar o nível. Alterar abre a área no questionário. Ninguém
            usa isto para avaliar o teu desempenho.
          </p>
        </>
      )}
    </div>
  );
}
