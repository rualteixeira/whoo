import { ErroApi, type UtilizadorAtual } from '@whoo/contracts';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api.ts';
import { Entrada } from './ecras/Entrada.tsx';
import { Estrutura, type Vista } from './ecras/Estrutura.tsx';
import { Inicio } from './ecras/Inicio.tsx';
import { Papeis } from './ecras/Papeis.tsx';

const vistaDoEndereco = (): Vista => (window.location.hash === '#/papeis' ? 'papeis' : 'inicio');

export function App() {
  const [estado, setEstado] = useState<'a-carregar' | 'fora' | 'dentro'>('a-carregar');
  const [utilizador, setUtilizador] = useState<UtilizadorAtual | null>(null);
  const [vista, setVista] = useState<Vista>(vistaDoEndereco);
  const [aviso, setAviso] = useState({ texto: '', aberto: false });
  const temporizador = useRef<number | undefined>(undefined);

  useEffect(() => {
    api
      .eu()
      .then((u) => {
        setUtilizador(u);
        setEstado('dentro');
      })
      .catch((e: unknown) => {
        if (!(e instanceof ErroApi) || e.estado !== 401) console.warn('Falha ao obter a sessão.');
        setEstado('fora');
      });
    const aoMudar = () => setVista(vistaDoEndereco());
    window.addEventListener('hashchange', aoMudar);
    return () => window.removeEventListener('hashchange', aoMudar);
  }, []);

  const avisar = useCallback((texto: string) => {
    window.clearTimeout(temporizador.current);
    setAviso({ texto, aberto: true });
    temporizador.current = window.setTimeout(() => setAviso((a) => ({ ...a, aberto: false })), 4000);
  }, []);

  async function sair() {
    await api.terminarSessao().catch(() => undefined);
    setUtilizador(null);
    setEstado('fora');
    window.history.replaceState(null, '', '/');
  }

  if (estado === 'a-carregar')
    return (
      <p className="sr-only" role="status">
        A carregar…
      </p>
    );
  if (estado === 'fora' || !utilizador) {
    return (
      <Entrada
        aoEntrar={(u) => {
          window.history.replaceState(null, '', '/');
          setUtilizador(u);
          setEstado('dentro');
        }}
      />
    );
  }

  const vistaPermitida =
    vista === 'papeis' && !utilizador.papeis.includes('gestor_competencias') ? 'inicio' : vista;
  return (
    <>
      <Estrutura utilizador={utilizador} vista={vistaPermitida} irPara={setVista} aoSair={() => void sair()}>
        {vistaPermitida === 'papeis' ? (
          <Papeis utilizador={utilizador} avisar={avisar} />
        ) : (
          <Inicio utilizador={utilizador} />
        )}
      </Estrutura>
      <div className="toast" role="status" aria-live="polite" data-open={aviso.aberto ? 'true' : 'false'}>
        {aviso.texto}
      </div>
    </>
  );
}
