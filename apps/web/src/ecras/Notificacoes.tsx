import { ErroApi, NOMES_TIPO_NOTIFICACAO, type ListaNotificacoes } from '@whoo/contracts';
import { useEffect, useState } from 'react';
import { api } from '../api.ts';
import { dataCurta, hora } from '../formato.ts';

interface Props {
  avisar(msg: string): void;
}

const ESTADOS = { pendente: 'Pendente', enviada: 'Enviada', falhou: 'Falhou' } as const;

/** O registo do que foi, ou seria, enviado por Teams e email (RF18, RF32). Só o admin. */
export function Notificacoes({ avisar }: Props) {
  const [lista, setLista] = useState<ListaNotificacoes | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [versao, setVersao] = useState(0);
  const [aCorrer, setACorrer] = useState(false);

  useEffect(() => {
    api
      .notificacoes()
      .then(setLista)
      .catch((e: unknown) =>
        setErro(e instanceof ErroApi ? e.message : 'Não foi possível carregar o registo.'),
      );
  }, [versao]);

  async function correr() {
    setACorrer(true);
    try {
      const r = await api.correrLembretes();
      avisar(
        `${r.criadas === 1 ? '1 notificação criada' : `${r.criadas} notificações criadas`}, ` +
          `${r.enviadas === 1 ? '1 enviada' : `${r.enviadas} enviadas`}.`,
      );
      setVersao((v) => v + 1);
    } catch (e) {
      avisar(e instanceof ErroApi ? e.message : 'Não foi possível correr os lembretes.');
    } finally {
      setACorrer(false);
    }
  }

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Notificações</h1>
          <p>Convites de revisão, lembretes trimestrais e cópias ao team lead.</p>
        </div>
        <div>
          <button type="button" className="btn btn-primary" disabled={aCorrer} onClick={() => void correr()}>
            Correr lembretes agora
          </button>
        </div>
      </div>

      {lista && (
        <div className="callout-md note">
          <p>
            {lista.modo === 'simulado'
              ? 'Teams e email estão simulados: nada sai daqui, fica só este registo do que seria enviado.'
              : 'Teams e email estão desligados: as notificações ficam pendentes até haver ligação.'}{' '}
            Os lembretes correm sozinhos todos os dias às 9h00.
          </p>
        </div>
      )}

      {erro && (
        <p className="error" role="alert">
          {erro}
        </p>
      )}
      {!lista && !erro && <p className="sub">A carregar…</p>}

      {lista &&
        (lista.notificacoes.length === 0 ? (
          <div className="empty-state">
            <strong>Ainda sem notificações</strong>
            Aparecem quando alguém é proposto para um pedido ou quando corre o lembrete trimestral.
          </div>
        ) : (
          <div
            className="table-wrap"
            role="region"
            aria-label="Notificações (desliza para o lado)"
            // Uma região que desliza tem de receber foco pelo teclado (axe: scrollable-region-focusable).
            // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
            tabIndex={0}
          >
            <table className="table tabela-cartoes">
              <caption className="sr-only">Registo das notificações</caption>
              <thead>
                <tr>
                  <th scope="col" style={{ width: '18%' }}>
                    Para
                  </th>
                  <th scope="col" style={{ width: '50%' }}>
                    Mensagem
                  </th>
                  <th scope="col" style={{ width: '16%' }}>
                    Criada
                  </th>
                  <th scope="col" style={{ width: '16%' }}>
                    Estado
                  </th>
                </tr>
              </thead>
              <tbody>
                {lista.notificacoes.map((n) => (
                  <tr key={n.id}>
                    <td>
                      {n.destinatario.nome}
                      <div className="sub">{NOMES_TIPO_NOTIFICACAO[n.tipo]}</div>
                    </td>
                    <td data-rotulo="Mensagem">
                      <strong style={{ fontWeight: 500 }}>{n.assunto}</strong>
                      <div className="sub">{n.texto}</div>
                    </td>
                    <td data-rotulo="Criada">
                      {dataCurta(n.criadaEm)}, {hora(n.criadaEm)}
                    </td>
                    <td data-rotulo="Estado">
                      <span
                        className={
                          n.estado === 'enviada'
                            ? 'tag'
                            : n.estado === 'falhou'
                              ? 'tag tag-warn'
                              : 'tag tag-line'
                        }
                      >
                        {ESTADOS[n.estado]}
                      </span>
                      {n.canal === 'simulado' && <div className="sub">simulado</div>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
    </div>
  );
}
