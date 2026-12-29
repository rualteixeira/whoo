import {
  ErroApi,
  NOMES_FONTES,
  textoValor,
  valoresIguais,
  type AreaCompetencia,
  type AvaliacaoAtual,
  type Catalogo,
  type CompetenciaNoGrupo,
  type Historico,
  type RespostaItem,
  type Valor,
} from '@whoo/contracts';
import { useEffect, useId, useRef, useState } from 'react';
import { ProporOutras } from '../../componentes/ProporOutras.tsx';
import { api } from '../../api.ts';
import { dataCurta, ha, hora } from '../../formato.ts';

type Respostas = Record<string, Valor>;

interface Props {
  area: AreaCompetencia;
  catalogo: Catalogo;
  atuais: Map<string, AvaliacaoAtual>;
  limiarMeses: number;
  /** Depois de guardar, confirmar ou mexer no rascunho: recarrega o progresso. */
  aoMudar(): void;
  avisar(msg: string): void;
}

const ESPERA_RASCUNHO_MS = 800;

/** Os valores que a escala da competência aceita: 0 a 4 e N/A, ou A1 a C2 (regras 3 e 6). */
function opcoes(
  c: CompetenciaNoGrupo,
  catalogo: Catalogo,
): { valor: Valor; rotulo: string; titulo?: string }[] {
  const escala = catalogo.escalas.find((e) => e.id === c.escalaId);
  const valores = escala?.valores ?? [];
  if (c.tipoEscala === 'cefr')
    return valores.map((v) => ({
      valor: { tipo: 'cefr', cefr: v.valor as 'A1' },
      rotulo: v.valor,
      titulo: v.nome,
    }));
  return [
    ...valores.map((v) => ({
      valor: { tipo: 'nivel' as const, nivel: Number(v.valor) as 0 },
      rotulo: v.valor,
      titulo: v.descricao ?? 'Definição por confirmar',
    })),
    { valor: { tipo: 'na' }, rotulo: 'N/A', titulo: 'Não consigo avaliar' },
  ];
}

export function AreaQuestionario({ area, catalogo, atuais, limiarMeses, aoMudar, avisar }: Props) {
  const id = useId();
  const [carregado, setCarregado] = useState(false);
  const [filtro, setFiltro] = useState<boolean | null>(null);
  const [respostas, setRespostas] = useState<Respostas>({});
  const [rascunhoEm, setRascunhoEm] = useState<string | null>(null);
  const [aGuardar, setAGuardar] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const alterado = useRef(false);

  const competencias = [
    ...new Map(area.grupos.flatMap((g) => g.competencias).map((c) => [c.id, c])).values(),
  ];

  // Começa com o rascunho, se houver; senão com os valores atuais (rever uma área é
  // confirmar o que não mudou). Itens sem valor ficam sem resposta.
  useEffect(() => {
    // O componente é remontado (key) quando a área muda, por isso o estado começa limpo.
    let cancelado = false;
    api
      .respostasArea(area.id)
      .then((r) => {
        if (cancelado) return;
        if (r.rascunho) {
          setFiltro(r.rascunho.filtro);
          setRespostas(Object.fromEntries(r.rascunho.respostas.map((x) => [x.competenciaId, x.valor])));
          setRascunhoEm(r.rascunho.atualizadoEm);
        } else {
          setFiltro(r.filtro);
          const atuaisDaArea: Respostas = {};
          if (r.filtro !== false)
            for (const c of competencias) {
              const a = atuais.get(c.id);
              if (a) atuaisDaArea[c.id] = a.valor;
            }
          setRespostas(atuaisDaArea);
          setRascunhoEm(null);
        }
        setCarregado(true);
      })
      .catch(() => setErro('Não foi possível carregar esta área.'));
    return () => {
      cancelado = true;
    };
    // Recarrega só ao mudar de área: os atuais mudam depois de guardar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [area.id]);

  const corpo = (): { filtro: boolean | null; respostas: RespostaItem[] } => ({
    filtro: area.temFiltro ? filtro : null,
    respostas:
      filtro === false
        ? []
        : Object.entries(respostas).map(([competenciaId, valor]) => ({ competenciaId, valor })),
  });

  // RF28: o rascunho grava-se sozinho, pouco depois de cada alteração.
  useEffect(() => {
    if (!carregado || !alterado.current) return;
    const t = window.setTimeout(() => {
      api
        .guardarRascunho(area.id, corpo())
        .then(() => {
          setRascunhoEm(new Date().toISOString());
          aoMudar();
        })
        .catch(() => setErro('Não foi possível guardar o rascunho.'));
    }, ESPERA_RASCUNHO_MS);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filtro, respostas, carregado]);

  function escolher(competenciaId: string, valor: Valor | null) {
    alterado.current = true;
    setRespostas((r) => {
      const n = { ...r };
      if (valor) n[competenciaId] = valor;
      else delete n[competenciaId];
      return n;
    });
  }

  async function guardar() {
    if (area.temFiltro && filtro === null) {
      setErro('Responde primeiro se tens experiência nesta área.');
      return;
    }
    setAGuardar(true);
    setErro(null);
    try {
      const r = await api.guardarArea(area.id, corpo());
      alterado.current = false;
      setRascunhoEm(null);
      avisar(
        filtro === false
          ? 'Área guardada: sem experiência.'
          : `Área guardada: ${r.declaradas} alteradas, ${r.confirmadas} confirmadas.`,
      );
      aoMudar();
    } catch (e) {
      setErro(e instanceof ErroApi ? e.message : 'Não foi possível guardar a área.');
    } finally {
      setAGuardar(false);
    }
  }

  async function descartar() {
    await api.descartarRascunho(area.id).catch(() => undefined);
    alterado.current = false;
    setFiltro(null);
    setRespostas({});
    setRascunhoEm(null);
    setCarregado(false);
    aoMudar();
    // Volta a ler os valores guardados.
    const r = await api.respostasArea(area.id);
    setFiltro(r.filtro);
    const n: Respostas = {};
    if (r.filtro !== false)
      for (const c of competencias) if (atuais.get(c.id)) n[c.id] = atuais.get(c.id)!.valor;
    setRespostas(n);
    setCarregado(true);
  }

  if (erro && !carregado)
    return (
      <p className="error" role="alert">
        {erro}
      </p>
    );
  if (!carregado) return <p className="sub">A carregar…</p>;

  const respondidas = competencias.filter((c) => respostas[c.id]).length;
  const ehIdioma = competencias.some((c) => c.tipoEscala === 'cefr');

  return (
    <section className="stack stack-sm" aria-labelledby={`${id}-titulo`}>
      <h2 className="section-title" id={`${id}-titulo`} style={{ marginBottom: 0 }}>
        {area.nome}
      </h2>
      {area.temFiltro && (
        <fieldset className="picks">
          <legend>Tens conhecimentos ou experiência prática nesta área?</legend>
          {[true, false].map((v) => (
            <label key={String(v)} className="pick">
              <input
                type="radio"
                name={`${id}-filtro`}
                checked={filtro === v}
                onChange={() => {
                  alterado.current = true;
                  setFiltro(v);
                }}
              />
              {v ? 'Sim' : 'Não'}
            </label>
          ))}
        </fieldset>
      )}

      {filtro === false ? (
        <div className="empty-state">
          <strong>Sem experiência nesta área</strong>
          Ao guardar, os {competencias.filter((c) => c.tipoEscala === 'nivel').length} itens ficam com nível
          0. Podes mudar de ideias a qualquer momento.
        </div>
      ) : (
        (!area.temFiltro || filtro === true) && (
          <>
            <p className="sub">
              {ehIdioma
                ? 'Escala europeia de referência para línguas, de A1 a C2. Deixa em branco os idiomas que não falas.'
                : 'Níveis de 0 a 4, ou N/A se não consegues avaliar (N/A não é 0). Deixa em branco o que não quiseres responder. A definição de cada nível ainda está por confirmar.'}
            </p>
            {area.grupos.map((g) => (
              <fieldset
                key={g.id}
                className="stack stack-sm"
                style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}
              >
                <legend className="grupo-titulo">{g.nome}</legend>
                {g.competencias.map((c) => (
                  <Item
                    key={c.id}
                    nome={`${id}-${g.id}-${c.id}`}
                    competencia={c}
                    catalogo={catalogo}
                    escolhido={respostas[c.id] ?? null}
                    atual={atuais.get(c.id) ?? null}
                    limiarMeses={limiarMeses}
                    aoEscolher={(v) => escolher(c.id, v)}
                    aoConfirmar={aoMudar}
                    avisar={avisar}
                  />
                ))}
              </fieldset>
            ))}
          </>
        )
      )}

      <p className="sub" role="status" aria-live="polite">
        {filtro !== false && `${respondidas} de ${competencias.length} com resposta. `}
        {rascunhoEm ? `Rascunho guardado às ${hora(rascunhoEm)}.` : ''}
      </p>
      {erro && (
        <p className="error" role="alert">
          {erro}
        </p>
      )}
      <div className="cell-actions">
        <button type="button" className="btn btn-primary" disabled={aGuardar} onClick={() => void guardar()}>
          Guardar área
        </button>
        {rascunhoEm && (
          <button type="button" className="btn" onClick={() => void descartar()}>
            Descartar rascunho
          </button>
        )}
      </div>
      {filtro !== false && !ehIdioma && <ProporOutras areaCompetenciaId={area.id} avisar={avisar} />}
    </section>
  );
}

interface ItemProps {
  nome: string;
  competencia: CompetenciaNoGrupo;
  catalogo: Catalogo;
  escolhido: Valor | null;
  atual: AvaliacaoAtual | null;
  limiarMeses: number;
  aoEscolher(v: Valor | null): void;
  aoConfirmar(): void;
  avisar(msg: string): void;
}

function Item({
  nome,
  competencia: c,
  catalogo,
  escolhido,
  atual,
  limiarMeses,
  aoEscolher,
  aoConfirmar,
  avisar,
}: ItemProps) {
  const [historico, setHistorico] = useState<Historico | null>(null);
  const [aConfirmar, setAConfirmar] = useState(false);
  const semAlteracao = atual && escolhido && valoresIguais(atual.valor, escolhido);

  async function confirmar() {
    setAConfirmar(true);
    try {
      await api.confirmar(c.id);
      avisar(`${c.nome}: nível confirmado.`);
      aoConfirmar();
    } catch (e) {
      avisar(e instanceof ErroApi ? e.message : 'Não foi possível confirmar.');
    } finally {
      setAConfirmar(false);
    }
  }

  return (
    <div className="panel item-avaliacao">
      <div className="item-cabecalho">
        <strong id={`${nome}-nome`}>{c.nome}</strong>
        {c.numeroAreas > 1 && <span className="tag tag-line">Em {c.numeroAreas} áreas</span>}
        {atual?.desatualizada && <span className="tag tag-warn">Desatualizado</span>}
      </div>
      <div className="pick-row" role="radiogroup" aria-labelledby={`${nome}-nome`}>
        {opcoes(c, catalogo).map((o) => (
          <label key={o.rotulo} className="pick pick-small" title={o.titulo}>
            <input
              type="radio"
              name={nome}
              checked={escolhido !== null && valoresIguais(escolhido, o.valor)}
              onChange={() => aoEscolher(o.valor)}
            />
            {o.rotulo}
          </label>
        ))}
        {escolhido && (
          <button type="button" className="btn btn-small" onClick={() => aoEscolher(null)}>
            Sem resposta
          </button>
        )}
      </div>
      <div className="item-estado">
        {atual ? (
          <span className="sub">
            Guardado: {textoValor(atual.valor)} · confirmado {ha(atual.confirmadaEm)}
            {atual.fonte !== 'autoavaliacao' && ` · ${NOMES_FONTES[atual.fonte]}`}
            {atual.desatualizada && ` (mais de ${limiarMeses} meses)`}
          </span>
        ) : (
          <span className="sub">Sem resposta guardada.</span>
        )}
        {atual && semAlteracao && (
          <button
            type="button"
            className="btn btn-small"
            disabled={aConfirmar}
            onClick={() => void confirmar()}
          >
            Confirmar {textoValor(atual.valor)}
            <span className="sr-only"> em {c.nome}</span>
          </button>
        )}
        {atual && (
          <details
            onToggle={(e) => {
              if ((e.target as HTMLDetailsElement).open && !historico)
                void api
                  .historico(c.id)
                  .then(setHistorico)
                  .catch(() => undefined);
            }}
          >
            <summary>
              Histórico<span className="sr-only"> de {c.nome}</span>
            </summary>
            {historico ? (
              <ol className="historico">
                {historico.registos.map((r) => (
                  <li key={r.id}>
                    {dataCurta(r.em)}: {textoValor(r.valor)} ·{' '}
                    {r.tipo === 'confirmacao'
                      ? 'confirmação'
                      : r.tipo === 'validacao'
                        ? 'validação'
                        : 'declaração'}{' '}
                    · {NOMES_FONTES[r.fonte]}
                  </li>
                ))}
              </ol>
            ) : (
              <p className="sub">A carregar…</p>
            )}
          </details>
        )}
      </div>
    </div>
  );
}
