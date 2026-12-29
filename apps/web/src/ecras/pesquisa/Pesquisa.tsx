import {
  caminhosExportacao,
  ErroApi,
  textoValor,
  type Catalogo,
  type Chefia,
  type PesquisaPedido,
  type ResultadoPesquisa,
} from '@whoo/contracts';
import { useEffect, useMemo, useState } from 'react';
import { api } from '../../api.ts';
import { Exportar } from '../../componentes/Exportar.tsx';
import {
  competenciasDe,
  condicoesProntas,
  CONDICOES_INICIAIS,
  ConstrutorCondicoes,
  type CondicaoEditada,
} from '../../componentes/ConstrutorCondicoes.tsx';
import { dataDaqui, ha, textoDisponibilidade } from '../../formato.ts';

const DISPONIBILIDADES = [
  { valor: '', rotulo: 'Todas' },
  { valor: '0', rotulo: 'Disponível já' },
  { valor: '1', rotulo: 'Disponível até 1 mês' },
  { valor: '3', rotulo: 'Disponível até 3 meses' },
];

/** RF07 a RF09: quem sabe fazer isto, quem está disponível e há quanto tempo o perfil foi revisto. */
export function Pesquisa() {
  const [catalogo, setCatalogo] = useState<Catalogo | null>(null);
  const [chefias, setChefias] = useState<Chefia[]>([]);
  const [condicoes, setCondicoes] = useState<CondicaoEditada[]>(CONDICOES_INICIAIS);
  const [funcaoId, setFuncaoId] = useState('');
  const [chefiaId, setChefiaId] = useState('');
  const [disponivel, setDisponivel] = useState('');
  const [anosTi, setAnosTi] = useState('');
  const [soValidados, setSoValidados] = useState(false);
  const [resultado, setResultado] = useState<ResultadoPesquisa | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([api.catalogo(), api.chefias()])
      .then(([c, l]) => {
        setCatalogo(c);
        setChefias(l.chefias);
      })
      .catch(() => setErro('Não foi possível carregar os filtros.'));
  }, []);

  const competencias = useMemo(() => competenciasDe(catalogo), [catalogo]);

  // O pedido só leva as alternativas completas; uma condição vazia não filtra.
  const anosValidos = anosTi.trim() === '' || (/^\d{1,2}$/.test(anosTi.trim()) && Number(anosTi) <= 60);
  const pedido = useMemo<PesquisaPedido>(() => {
    const prontas = condicoesProntas(condicoes, competencias);
    return {
      condicoes: prontas,
      funcaoIds: funcaoId ? [funcaoId] : [],
      chefiaPessoaId: chefiaId || null,
      anosTiMinimo: anosValidos && anosTi.trim() ? Number(anosTi) : null,
      disponivelAte: disponivel ? dataDaqui(Number(disponivel)) : null,
      soValidados,
    };
  }, [condicoes, competencias, funcaoId, chefiaId, anosTi, anosValidos, disponivel, soValidados]);
  const chave = JSON.stringify(pedido);

  useEffect(() => {
    if (!catalogo) return;
    let atual = true;
    const t = window.setTimeout(() => {
      api
        .pesquisar(JSON.parse(chave) as PesquisaPedido)
        .then((r) => {
          if (!atual) return;
          setResultado(r);
          setErro(null);
        })
        .catch((e: unknown) => {
          if (atual) setErro(e instanceof ErroApi ? e.message : 'Não foi possível pesquisar.');
        });
    }, 250);
    return () => {
      atual = false;
      window.clearTimeout(t);
    };
  }, [chave, catalogo]);

  if (!catalogo)
    return (
      <div className="page">
        {erro ? (
          <p className="error" role="alert">
            {erro}
          </p>
        ) : (
          <p className="sub">A carregar…</p>
        )}
      </div>
    );

  const comCondicoes = pedido.condicoes!.length > 0;

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Pesquisa de colaboradores</h1>
          <p>Competência, nível, disponibilidade e frescura do perfil.</p>
        </div>
        {resultado && resultado.pessoas.length > 0 && (
          <Exportar
            rotulo="Exportar resultados da pesquisa"
            caminho={(f) => caminhosExportacao.pesquisa(f)}
            corpo={pedido}
          />
        )}
      </div>

      <section aria-labelledby="titulo-condicoes" className="pesquisa-condicoes">
        <h2 id="titulo-condicoes" className="section-title">
          Competências
        </h2>
        <p className="sub">
          A pessoa tem de cumprir todas as condições. Dentro de cada condição, basta uma das competências. N/A
          e sem resposta nunca contam como nível.
        </p>
        <ConstrutorCondicoes catalogo={catalogo} condicoes={condicoes} aoMudar={setCondicoes} />
      </section>

      <section aria-label="Outros filtros" className="toolbar">
        <label className="filter">
          Função
          <select value={funcaoId} onChange={(e) => setFuncaoId(e.target.value)}>
            <option value="">Todas</option>
            {catalogo.funcoes
              .filter((f) => f.podeSerAtual && f.estado === 'ativa')
              .map((f) => (
                <option key={f.id} value={f.id}>
                  {f.nome}
                </option>
              ))}
          </select>
        </label>
        {chefias.length > 0 && (
          <label className="filter">
            Team lead
            <select value={chefiaId} onChange={(e) => setChefiaId(e.target.value)}>
              <option value="">Todos</option>
              {chefias.map((c) => (
                <option key={c.pessoaId} value={c.pessoaId}>
                  {c.nome}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="filter">
          Disponibilidade
          <select value={disponivel} onChange={(e) => setDisponivel(e.target.value)}>
            {DISPONIBILIDADES.map((d) => (
              <option key={d.valor} value={d.valor}>
                {d.rotulo}
              </option>
            ))}
          </select>
        </label>
        <label className="filter">
          Anos em TI (mínimo)
          <input
            type="text"
            inputMode="numeric"
            value={anosTi}
            aria-invalid={!anosValidos}
            onChange={(e) => setAnosTi(e.target.value)}
          />
        </label>
        <fieldset className="picks" style={{ alignSelf: 'flex-end' }}>
          <legend className="sr-only">Níveis a considerar</legend>
          <label className="pick">
            <input type="radio" name="niveis" checked={!soValidados} onChange={() => setSoValidados(false)} />
            Todos os níveis
          </label>
          <label className="pick">
            <input type="radio" name="niveis" checked={soValidados} onChange={() => setSoValidados(true)} />
            Só validados
          </label>
        </fieldset>
      </section>

      {erro && (
        <p className="error" role="alert">
          {erro}
        </p>
      )}

      {resultado && (
        <>
          <p className="sub" role="status">
            {resultado.total} de {resultado.noAmbito} colaboradores
            {comCondicoes ? ' correspondem, por ordem de adequação.' : '.'}
            {resultado.ambito === 'equipa' && ' Vês só a tua equipa.'}
          </p>
          {resultado.pessoas.length > 0 ? (
            <div
              className="table-wrap"
              role="region"
              aria-label="Resultados (desliza para o lado)"
              // Uma região que desliza tem de receber foco pelo teclado (axe: scrollable-region-focusable).
              // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
              tabIndex={0}
            >
              <table className="table tabela-cartoes">
                <caption className="sr-only">Resultados da pesquisa</caption>
                <thead>
                  <tr>
                    <th scope="col" style={{ width: '16%' }}>
                      Colaborador
                    </th>
                    <th scope="col" style={{ width: '21%' }}>
                      Função
                    </th>
                    <th scope="col" style={{ width: '29%' }}>
                      Competências
                    </th>
                    <th scope="col" style={{ width: '15%' }}>
                      Disponibilidade
                    </th>
                    <th scope="col" style={{ width: '19%' }}>
                      Perfil
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {resultado.pessoas.map((p) => (
                    <tr key={p.pessoaId}>
                      <td>
                        <a href={`#/pessoa/${p.pessoaId}`}>{p.nome}</a>
                      </td>
                      <td data-rotulo="Função">
                        {p.funcaoAtual ?? p.cargo ?? 'Sem função indicada'}
                        {p.chefia && <div className="sub">Team lead: {p.chefia.nome}</div>}
                      </td>
                      <td data-rotulo="Competências">
                        <div className="chips">
                          {p.competencias.map((c) => (
                            <span key={c.competenciaId} className={c.validacao ? 'tag' : 'tag tag-line'}>
                              {c.nome} {textoValor(c.valor)} · {c.validacao ? 'validado' : 'declarado'}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td data-rotulo="Disponibilidade">{textoDisponibilidade(p.disponibilidade)}</td>
                      <td data-rotulo="Perfil">
                        {p.desatualizado && <span className="tag tag-warn">Desatualizado</span>}{' '}
                        {p.atualizadoEm ? `Atualizado ${ha(p.atualizadoEm)}` : 'Sem respostas'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="empty-state">
              <strong>Ninguém corresponde a estes critérios</strong>
              Baixa o nível mínimo, retira o filtro de validados ou procura uma competência parecida.
            </div>
          )}
          <p className="sub">
            Um nível validado foi confirmado pela chefia direta. Um declarado é a autoavaliação do
            colaborador. Perfis com mais de {resultado.limiarFrescuraMeses} meses contam como desatualizados.
          </p>
        </>
      )}
    </div>
  );
}
