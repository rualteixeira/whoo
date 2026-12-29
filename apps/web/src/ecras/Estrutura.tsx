import { NOMES_PAPEIS, type UtilizadorAtual } from '@whoo/contracts';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { LogotipoWhoo, MarcaNoesis } from '../componentes/Marca.tsx';
import { SeletorTema } from '../componentes/SeletorTema.tsx';

export type Vista =
  | 'inicio'
  | 'perfil'
  | 'rever'
  | 'desenvolvimento'
  | 'cv'
  | 'partilha'
  | 'pesquisa'
  | 'pessoa'
  | 'pedidos'
  | 'pedido'
  | 'novo-pedido'
  | 'atraso'
  | 'mapa'
  | 'indicadores'
  | 'catalogo'
  | 'papeis'
  | 'notificacoes'
  | 'propostas';

interface Props {
  utilizador: UtilizadorAtual;
  podePesquisar: boolean;
  podeVerPedidos: boolean;
  podeVerAtraso: boolean;
  /** RF20: quem pesquisa (a área ou a sua equipa) vê o mapa. */
  podeVerMapa: boolean;
  vista: Vista;
  irPara(v: Vista): void;
  aoSair(): void;
  children: ReactNode;
}

export function Estrutura({
  utilizador,
  podePesquisar,
  podeVerPedidos,
  podeVerAtraso,
  podeVerMapa,
  vista,
  irPara,
  aoSair,
  children,
}: Props) {
  const [aberto, setAberto] = useState(false);
  const main = useRef<HTMLElement>(null);
  const eAdmin = utilizador.papeis.includes('gestor_competencias');

  // Ao mudar de vista, o foco passa para o conteúdo (leitores de ecrã e teclado). Na primeira
  // pintura não: aí o primeiro Tab tem de chegar a "Saltar para o conteúdo".
  const vistaAnterior = useRef(vista);
  useEffect(() => {
    if (vistaAnterior.current !== vista) main.current?.focus();
    vistaAnterior.current = vista;
  }, [vista]);

  const ligacao = (v: Vista, rotulo: string) => {
    // A ficha de uma pessoa abre-se a partir da pesquisa: a pesquisa fica assinalada.
    const ativa =
      vista === v ||
      (v === 'pesquisa' && vista === 'pessoa') ||
      (v === 'perfil' && (vista === 'rever' || vista === 'desenvolvimento' || vista === 'cv')) ||
      (v === 'pedidos' && (vista === 'pedido' || vista === 'novo-pedido'));
    return (
      <a
        href={`#/${v}`}
        className={ativa ? 'nav-link active' : 'nav-link'}
        aria-current={ativa ? 'page' : undefined}
        onClick={() => {
          irPara(v);
          setAberto(false);
        }}
      >
        {rotulo}
      </a>
    );
  };

  const papeis = [
    ...utilizador.papeis.map((p) => NOMES_PAPEIS[p]),
    ...(utilizador.ehTeamLead ? ['Team lead'] : []),
  ];

  return (
    <div className="shell">
      <a className="saltar" href="#conteudo">
        Saltar para o conteúdo
      </a>
      <nav className={aberto ? 'nav open' : 'nav'} aria-label="Navegação principal">
        <div className="nav-bar">
          <div className="nav-brand">
            <LogotipoWhoo />
            <span className="nav-tagline" style={{ fontSize: 13, color: 'var(--muted)' }}>
              Whoo knows?
            </span>
          </div>
          <button
            type="button"
            className="nav-toggle"
            aria-expanded={aberto}
            aria-controls="painel-navegacao"
            aria-label={aberto ? 'Fechar menu' : 'Abrir menu'}
            onClick={() => setAberto(!aberto)}
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              aria-hidden="true"
            >
              {aberto ? <path d="M5 5l10 10M15 5L5 15" /> : <path d="M3 6h14M3 10h14M3 14h14" />}
            </svg>
          </button>
        </div>
        <div className="nav-panel" id="painel-navegacao">
          <div className="nav-links">
            {ligacao('inicio', 'Início')}
            {ligacao('perfil', 'O meu perfil')}
            {podePesquisar && ligacao('pesquisa', 'Pesquisa')}
            {podeVerPedidos && ligacao('pedidos', 'Pedidos de recursos')}
            {podeVerAtraso && ligacao('atraso', 'Perfis em atraso')}
            {podeVerMapa && ligacao('mapa', 'Mapa de competências')}
            {podeVerPedidos && ligacao('indicadores', 'Indicadores de pedidos')}
            {ligacao('partilha', 'Formação e mentoria')}
            {eAdmin && (
              <>
                <hr className="nav-sep" />
                <span className="nav-group">Gestão</span>
                {ligacao('catalogo', 'Catálogo')}
                {ligacao('propostas', 'Propostas')}
                {ligacao('papeis', 'Papéis')}
                {ligacao('notificacoes', 'Notificações')}
              </>
            )}
          </div>
          <div className="nav-user">
            <strong className="nav-name">{utilizador.nome}</strong>
            <span>{utilizador.cargo ?? 'Sem cargo no Entra'}</span>
            {papeis.length > 0 && <span>{papeis.join(' · ')}</span>}
            <button type="button" className="btn btn-small" onClick={aoSair}>
              Terminar sessão
            </button>
          </div>
          <SeletorTema />
          <MarcaNoesis />
        </div>
      </nav>
      <main className="main" id="conteudo" tabIndex={-1} ref={main}>
        {children}
      </main>
    </div>
  );
}
