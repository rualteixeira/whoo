import type { ConfiguracaoLogin, PessoaSimulada, UtilizadorAtual } from '@whoo/contracts';
import { useEffect, useId, useState } from 'react';
import { api } from '../api.ts';
import { LogotipoWhoo } from '../componentes/Marca.tsx';
import { SeletorTema } from '../componentes/SeletorTema.tsx';

interface Props {
  aoEntrar(u: UtilizadorAtual): void;
}

export function Entrada({ aoEntrar }: Props) {
  const [config, setConfig] = useState<ConfiguracaoLogin | null>(null);
  const [pessoas, setPessoas] = useState<PessoaSimulada[]>([]);
  const [escolhida, setEscolhida] = useState('');
  const [erro, setErro] = useState<string | null>(() =>
    new URLSearchParams(window.location.search).get('erro') === 'login'
      ? 'Não foi possível entrar com a conta da organização. Tenta outra vez.'
      : null,
  );
  const [aEntrar, setAEntrar] = useState(false);
  const idPessoa = useId();

  useEffect(() => {
    api
      .configuracaoLogin()
      .then(async (c) => {
        setConfig(c);
        if (c.simuladoDisponivel) {
          const r = await api.pessoasSimuladas();
          setPessoas(r.pessoas);
          setEscolhida(r.pessoas[0]?.entraOid ?? '');
        }
      })
      .catch(() => setErro('Não foi possível contactar o servidor.'));
  }, []);

  async function entrarSimulado() {
    setAEntrar(true);
    setErro(null);
    try {
      aoEntrar(await api.loginSimulado({ entraOid: escolhida }));
    } catch {
      setErro('Esta pessoa não conseguiu entrar.');
    } finally {
      setAEntrar(false);
    }
  }

  return (
    <main className="gate" id="conteudo">
      <div className="gate-card">
        <LogotipoWhoo altura={44} />
        <h1>Entrar no Whoo</h1>
        <p>Quem sabe fazer isto, quem está disponível e se o pedido foi satisfeito.</p>

        {erro && (
          <p className="gate-note warn" role="alert">
            {erro}
          </p>
        )}

        {config?.entraDisponivel && (
          <a className="btn btn-primary gate-action" href="/api/v1/auth/entrar">
            Entrar com a conta da organização
          </a>
        )}

        {config && !config.entraDisponivel && !config.simuladoDisponivel && (
          <p className="gate-note warn">O login com o Entra ID ainda não está configurado neste servidor.</p>
        )}

        {config?.simuladoDisponivel && (
          <form
            className="stack-sm"
            style={{ display: 'flex', flexDirection: 'column' }}
            onSubmit={(e) => {
              e.preventDefault();
              void entrarSimulado();
            }}
          >
            <h2>Login simulado</h2>
            <p className="gate-hint">
              Só existe em desenvolvimento, com pessoas fictícias. Em produção este formulário não aparece e a
              API recusa-o.
            </p>
            <label className="filter" htmlFor={idPessoa}>
              Entrar como
            </label>
            <select id={idPessoa} value={escolhida} onChange={(e) => setEscolhida(e.target.value)}>
              {pessoas.map((p) => (
                <option key={p.entraOid} value={p.entraOid}>
                  {p.nome} · {p.descricao}
                </option>
              ))}
            </select>
            <button type="submit" className="btn btn-primary" disabled={!escolhida || aEntrar}>
              {aEntrar ? 'A entrar…' : 'Entrar'}
            </button>
          </form>
        )}

        <p className="gate-hint">O Whoo não serve para avaliação de desempenho.</p>
        <SeletorTema className="gate-theme" />
      </div>
    </main>
  );
}
