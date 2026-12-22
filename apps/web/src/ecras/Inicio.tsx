import { NOMES_PAPEIS, type UtilizadorAtual } from '@whoo/contracts';

export function Inicio({ utilizador }: { utilizador: UtilizadorAtual }) {
  const papeis = utilizador.papeis.map((p) => NOMES_PAPEIS[p]);
  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Olá, {utilizador.nome.split(' ')[0]}</h1>
          <p>
            Começa por <a href="#/perfil">O meu perfil</a>: a caracterização e o questionário de competências.
            A pesquisa e os pedidos chegam nas próximas fases.
          </p>
        </div>
      </div>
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
