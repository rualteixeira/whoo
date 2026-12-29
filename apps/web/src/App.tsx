import { ErroApi, type UtilizadorAtual } from '@whoo/contracts';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api.ts';
import { Entrada } from './ecras/Entrada.tsx';
import { Estrutura, type Vista } from './ecras/Estrutura.tsx';
import { Inicio } from './ecras/Inicio.tsx';
import { Papeis } from './ecras/Papeis.tsx';
import { GestaoCatalogo } from './ecras/catalogo/GestaoCatalogo.tsx';
import { NovoPedido } from './ecras/pedidos/NovoPedido.tsx';
import { Pedido } from './ecras/pedidos/Pedido.tsx';
import { Pedidos } from './ecras/pedidos/Pedidos.tsx';
import { MeuPerfil } from './ecras/perfil/MeuPerfil.tsx';
import { Ficha } from './ecras/pesquisa/Ficha.tsx';
import { Pesquisa } from './ecras/pesquisa/Pesquisa.tsx';

const VISTAS: Vista[] = ['inicio', 'perfil', 'pesquisa', 'pedidos', 'catalogo', 'papeis'];
/** Só de gestão: quem não é gestor de competências volta ao início (a API também recusa). */
const SO_ADMIN: Vista[] = ['catalogo', 'papeis'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface Endereco {
  vista: Vista;
  pessoaId?: string;
  pedidoId?: string;
}

/** #/pesquisa, #/pessoa/<id>, #/pedidos, #/pedidos/novo, #/pedido/<id>, #/perfil... */
const enderecoAtual = (): Endereco => {
  const [v, id] = window.location.hash.replace(/^#\//, '').split('/');
  if (v === 'pessoa' && id && UUID.test(id)) return { vista: 'pessoa', pessoaId: id };
  if (v === 'pedido' && id && UUID.test(id)) return { vista: 'pedido', pedidoId: id };
  if (v === 'pedidos' && id === 'novo') return { vista: 'novo-pedido' };
  return { vista: VISTAS.includes(v as Vista) ? (v as Vista) : 'inicio' };
};

/** D-02: pesquisa quem tem um papel ou é team lead (a API decide; isto só esconde a ligação). */
const podePesquisar = (u: UtilizadorAtual) => u.papeis.length > 0 || u.ehTeamLead;
/** RF16: veem os pedidos o requisitante, o gestor de recursos e o admin. */
const podeVerPedidos = (u: UtilizadorAtual) => u.papeis.length > 0;
/** RF11 e RF13: criam pedidos e propõem candidatos o requisitante e o gestor de recursos. */
const podeProporPedidos = (u: UtilizadorAtual) =>
  u.papeis.includes('requisitante') || u.papeis.includes('gestor_recursos');
const VISTAS_PEDIDOS: Vista[] = ['pedidos', 'pedido', 'novo-pedido'];

export function App() {
  const [estado, setEstado] = useState<'a-carregar' | 'fora' | 'dentro'>('a-carregar');
  const [utilizador, setUtilizador] = useState<UtilizadorAtual | null>(null);
  const [endereco, setEndereco] = useState<Endereco>(enderecoAtual);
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
    const aoMudar = () => setEndereco(enderecoAtual());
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

  const { vista, pessoaId, pedidoId } = endereco;
  const pesquisa = podePesquisar(utilizador);
  const pedidos = podeVerPedidos(utilizador);
  const propoe = podeProporPedidos(utilizador);
  const vistaPermitida =
    (SO_ADMIN.includes(vista) && !utilizador.papeis.includes('gestor_competencias')) ||
    (vista === 'pesquisa' && !pesquisa) ||
    (VISTAS_PEDIDOS.includes(vista) && !pedidos) ||
    (vista === 'novo-pedido' && !propoe)
      ? 'inicio'
      : vista;
  return (
    <>
      <Estrutura
        utilizador={utilizador}
        podePesquisar={pesquisa}
        podeVerPedidos={pedidos}
        vista={vistaPermitida}
        irPara={(v) => setEndereco({ vista: v })}
        aoSair={() => void sair()}
      >
        {vistaPermitida === 'papeis' && <Papeis utilizador={utilizador} avisar={avisar} />}
        {vistaPermitida === 'catalogo' && <GestaoCatalogo avisar={avisar} />}
        {vistaPermitida === 'perfil' && <MeuPerfil utilizador={utilizador} avisar={avisar} />}
        {vistaPermitida === 'pesquisa' && <Pesquisa />}
        {vistaPermitida === 'pessoa' && pessoaId && (
          <Ficha
            key={pessoaId}
            pessoaId={pessoaId}
            podePesquisar={pesquisa}
            podePropor={propoe}
            avisar={avisar}
          />
        )}
        {vistaPermitida === 'pedidos' && <Pedidos />}
        {vistaPermitida === 'novo-pedido' && <NovoPedido avisar={avisar} />}
        {vistaPermitida === 'pedido' && pedidoId && (
          <Pedido key={pedidoId} pedidoId={pedidoId} avisar={avisar} />
        )}
        {vistaPermitida === 'inicio' && <Inicio utilizador={utilizador} />}
      </Estrutura>
      <div className="toast" role="status" aria-live="polite" data-open={aviso.aberto ? 'true' : 'false'}>
        {aviso.texto}
      </div>
    </>
  );
}
