import { ErroApi, type Catalogo } from '@whoo/contracts';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { api } from '../../api.ts';
import {
  competenciasDe,
  condicoesProntas,
  CONDICOES_INICIAIS,
  ConstrutorCondicoes,
  type CondicaoEditada,
} from '../../componentes/ConstrutorCondicoes.tsx';
import { dataDaqui } from '../../formato.ts';

interface Props {
  avisar(msg: string): void;
}

const inteiro = (s: string, min: number, max: number) =>
  /^\d{1,3}$/.test(s.trim()) && Number(s) >= min && Number(s) <= max ? Number(s) : null;

/** RF11: cliente ou oportunidade, perfil pretendido, quantidade, início e duração. */
export function NovoPedido({ avisar }: Props) {
  const [catalogo, setCatalogo] = useState<Catalogo | null>(null);
  const [cliente, setCliente] = useState('');
  const [oportunidade, setOportunidade] = useState('');
  const [condicoes, setCondicoes] = useState<CondicaoEditada[]>(CONDICOES_INICIAIS);
  const [quantidade, setQuantidade] = useState('1');
  const [dataInicio, setDataInicio] = useState(dataDaqui(1));
  const [duracao, setDuracao] = useState('6');
  const [descricao, setDescricao] = useState('');
  const [erros, setErros] = useState<string[]>([]);
  const [aGuardar, setAGuardar] = useState(false);

  useEffect(() => {
    api
      .catalogo()
      .then(setCatalogo)
      .catch(() => setErros(['Não foi possível carregar o catálogo.']));
  }, []);
  const competencias = useMemo(() => competenciasDe(catalogo), [catalogo]);

  async function registar(e: FormEvent) {
    e.preventDefault();
    const prontas = condicoesProntas(condicoes, competencias);
    const q = inteiro(quantidade, 1, 50);
    const d = inteiro(duracao, 1, 60);
    const problemas = [
      !cliente.trim() && !oportunidade.trim() && 'Indica o cliente ou a oportunidade.',
      !prontas.length && 'Indica pelo menos uma competência com nível.',
      q === null && 'O número de pessoas tem de ser de 1 a 50.',
      !/^\d{4}-\d{2}-\d{2}$/.test(dataInicio) && 'Indica a data de início.',
      d === null && 'A duração tem de ser de 1 a 60 meses.',
    ].filter((x): x is string => typeof x === 'string');
    setErros(problemas);
    if (problemas.length) return;
    setAGuardar(true);
    try {
      const { id } = await api.criarPedido({
        cliente,
        oportunidade,
        descricao,
        condicoes: prontas,
        quantidade: q!,
        dataInicio,
        duracaoMeses: d!,
      });
      avisar('Pedido registado. Já podes propor candidatos.');
      window.location.hash = `#/pedido/${id}`;
    } catch (x) {
      setErros([x instanceof ErroApi ? x.message : 'Não foi possível registar o pedido.']);
      setAGuardar(false);
    }
  }

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Novo pedido de recursos</h1>
          <p>O perfil pretendido serve para sugerir candidatos.</p>
        </div>
      </div>

      {!catalogo ? (
        erros.length ? (
          <p className="error" role="alert">
            {erros[0]}
          </p>
        ) : (
          <p className="sub">A carregar…</p>
        )
      ) : (
        <form className="panel" onSubmit={(e) => void registar(e)} noValidate aria-label="Novo pedido">
          <div className="form">
            <div className="form-row">
              <label className="filter">
                Cliente
                <input
                  type="text"
                  value={cliente}
                  maxLength={200}
                  onChange={(e) => setCliente(e.target.value)}
                />
              </label>
              <label className="filter">
                Oportunidade ou projeto
                <input
                  type="text"
                  value={oportunidade}
                  maxLength={200}
                  onChange={(e) => setOportunidade(e.target.value)}
                />
              </label>
            </div>
            <p className="sub" style={{ margin: '-8px 0 0' }}>
              Basta um dos dois.
            </p>

            <section aria-labelledby="titulo-perfil" className="pesquisa-condicoes">
              <h2 id="titulo-perfil" className="section-title">
                Perfil pretendido
              </h2>
              <p className="sub">
                Cada candidato tem de cumprir todas as condições. Dentro de cada condição, basta uma das
                competências.
              </p>
              <ConstrutorCondicoes catalogo={catalogo} condicoes={condicoes} aoMudar={setCondicoes} />
            </section>

            <div className="form-row">
              <label className="filter">
                Número de pessoas
                <input
                  type="text"
                  inputMode="numeric"
                  value={quantidade}
                  onChange={(e) => setQuantidade(e.target.value)}
                />
              </label>
              <label className="filter">
                Data de início
                <input type="date" value={dataInicio} onChange={(e) => setDataInicio(e.target.value)} />
              </label>
              <label className="filter">
                Duração (meses)
                <input
                  type="text"
                  inputMode="numeric"
                  value={duracao}
                  onChange={(e) => setDuracao(e.target.value)}
                />
              </label>
            </div>
            <label className="filter">
              Notas (opcional)
              <textarea
                rows={3}
                maxLength={2000}
                value={descricao}
                onChange={(e) => setDescricao(e.target.value)}
              />
            </label>

            {erros.length > 0 && (
              <div className="error" role="alert">
                {erros.map((x) => (
                  <p key={x} style={{ margin: 0 }}>
                    {x}
                  </p>
                ))}
              </div>
            )}
            <div className="pick-row">
              <button type="submit" className="btn btn-primary" disabled={aGuardar}>
                Registar pedido
              </button>
              <a className="btn" href="#/pedidos">
                Cancelar
              </a>
            </div>
          </div>
        </form>
      )}
    </div>
  );
}
