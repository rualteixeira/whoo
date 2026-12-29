import { NOMES_PAPEIS, type UtilizadorAtual } from '@whoo/contracts';
import { useEffect, useState } from 'react';
import { api } from '../api.ts';

export function Inicio({ utilizador }: { utilizador: UtilizadorAtual }) {
  const papeis = utilizador.papeis.map((p) => NOMES_PAPEIS[p]);
  const [porRever, setPorRever] = useState<number | null>(null);
  const [aExpirar, setAExpirar] = useState(0);

  // RF17 e RF18: o que está por confirmar (desatualizado ou pedido num convite) aparece logo aqui.
  useEffect(() => {
    api
      .minhaRevisao()
      .then((r) => setPorRever(r.competencias.length))
      .catch(() => setPorRever(null));
    // RF29: alerta de expiração das certificações.
    api
      .certificacoes()
      .then((r) =>
        setAExpirar(
          r.certificacoes.filter((c) => c.situacao === 'a_expirar' || c.situacao === 'expirada').length,
        ),
      )
      .catch(() => setAExpirar(0));
  }, []);

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Olá, {utilizador.nome.split(' ')[0]}</h1>
          <p>
            Começa por <a href="#/perfil">O meu perfil</a>: a caracterização e o questionário de competências.
          </p>
        </div>
      </div>
      {porRever !== null && porRever > 0 && (
        <div className="callout-md warn">
          <p>
            <strong>
              {porRever === 1 ? 'Tens 1 competência por rever.' : `Tens ${porRever} competências por rever.`}
            </strong>{' '}
            Confirmar o que não mudou é um clique. <a href="#/rever">Rever agora</a>
          </p>
        </div>
      )}
      {aExpirar > 0 && (
        <div className="callout-md warn">
          <p>
            <strong>
              {aExpirar === 1
                ? 'Tens 1 certificação a expirar ou expirada.'
                : `Tens ${aExpirar} certificações a expirar ou expiradas.`}
            </strong>{' '}
            <a href="#/desenvolvimento">Ver certificações</a>
          </p>
        </div>
      )}
      <section className="panel" aria-labelledby="titulo-conta">
        <h2 id="titulo-conta">A tua conta</h2>
        <dl className="cartao-dados">
          <dt>Área</dt>
          <dd>{utilizador.area.nome}</dd>
          <dt>Cargo</dt>
          <dd>{utilizador.cargo ?? 'Sem cargo no Entra'}</dd>
          <dt>Chefia direta</dt>
          <dd>{utilizador.chefia ? (utilizador.chefia.nome ?? 'Fora da área') : 'Sem chefia no Entra'}</dd>
          <dt>Papéis</dt>
          <dd>{['Colaborador', ...papeis, ...(utilizador.ehTeamLead ? ['Team lead'] : [])].join(', ')}</dd>
        </dl>
        <p className="sub">
          A chefia vem do Entra ID e não se edita aqui. Se estiver errada, fala com os Recursos Humanos ou com
          a IT.
        </p>
      </section>
    </div>
  );
}
