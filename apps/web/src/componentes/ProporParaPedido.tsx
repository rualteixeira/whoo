import { ErroApi, estadoFinal, type ResumoPedido } from '@whoo/contracts';
import { useEffect, useState } from 'react';
import { api } from '../api.ts';
import { tituloPedido } from '../formato.ts';

interface Props {
  pessoaId: string;
  nome: string;
  avisar(msg: string): void;
}

/** RF13: propor esta pessoa para um pedido ainda por satisfazer. */
export function ProporParaPedido({ pessoaId, nome, avisar }: Props) {
  const [pedidos, setPedidos] = useState<ResumoPedido[] | null>(null);
  const [erroAoCarregar, setErroAoCarregar] = useState<string | null>(null);
  const [escolhido, setEscolhido] = useState('');
  const [aGuardar, setAGuardar] = useState(false);

  useEffect(() => {
    api
      .pedidos()
      .then((l) => {
        const ativos = l.pedidos.filter((p) => !estadoFinal(p.estado));
        setPedidos(ativos);
        // Não apaga uma escolha já feita enquanto a lista carregava.
        setEscolhido((atual) => (ativos.some((p) => p.id === atual) ? atual : (ativos[0]?.id ?? '')));
      })
      .catch((e: unknown) =>
        setErroAoCarregar(e instanceof ErroApi ? e.message : 'Não foi possível carregar os pedidos.'),
      );
  }, []);

  if (erroAoCarregar) {
    return (
      <div className="callout">
        <h2>Propor para um pedido</h2>
        <p className="error" role="alert">
          {erroAoCarregar}
        </p>
      </div>
    );
  }
  if (!pedidos) return null;

  async function propor() {
    const p = pedidos!.find((x) => x.id === escolhido);
    if (!p) return;
    setAGuardar(true);
    try {
      await api.propor(p.id, pessoaId);
      avisar(`${nome} proposto para ${tituloPedido(p)}.`);
    } catch (e) {
      avisar(e instanceof ErroApi ? e.message : 'Não foi possível propor.');
    } finally {
      setAGuardar(false);
    }
  }

  return (
    <div className="callout">
      <h2>Propor para um pedido</h2>
      {pedidos.length === 0 ? (
        <p>Não há pedidos por satisfazer.</p>
      ) : (
        <>
          <label className="filter">
            Pedido
            <select value={escolhido} onChange={(e) => setEscolhido(e.target.value)}>
              {pedidos.map((p) => (
                <option key={p.id} value={p.id}>
                  {tituloPedido(p)}
                </option>
              ))}
            </select>
          </label>
          <button type="button" className="btn btn-primary" disabled={aGuardar} onClick={() => void propor()}>
            Propor esta pessoa
          </button>
        </>
      )}
    </div>
  );
}
