import type {
  AvaliacaoAtual,
  Catalogo,
  Disponibilidade,
  MinhasAvaliacoes,
  ProgressoArea,
  UtilizadorAtual,
} from '@whoo/contracts';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../../api.ts';
import { EditorDisponibilidade } from '../../componentes/EditorDisponibilidade.tsx';
import { ha } from '../../formato.ts';
import { AreaQuestionario } from './AreaQuestionario.tsx';
import { Caracterizacao } from './Caracterizacao.tsx';

/** Concluída: respondeu "Não" ao filtro ou deu resposta a todos os itens. */
const concluida = (p: ProgressoArea) =>
  p.filtro === false || (p.totalItens > 0 && p.respondidos === p.totalItens);

function metaDa(p: ProgressoArea): string {
  if (p.temRascunho) return 'Rascunho por guardar';
  if (p.filtro === false) return 'Sem experiência';
  if (p.guardadaEm) return `Guardada ${ha(p.guardadaEm)}`;
  return 'Por responder';
}

/** RF01, RF02, RF17 e RF28: o questionário que substitui os formulários F01 a F05. */
interface Props {
  utilizador: UtilizadorAtual;
  /** #/perfil/<área>: abre esta área (por exemplo, a partir de "Rever competências"). */
  areaInicial?: string | undefined;
  avisar(msg: string): void;
}

export function MeuPerfil({ utilizador, areaInicial, avisar }: Props) {
  const [catalogo, setCatalogo] = useState<Catalogo | null>(null);
  const [minhas, setMinhas] = useState<MinhasAvaliacoes | null>(null);
  const [areaId, setAreaId] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  // D-03: a disponibilidade vem da própria pessoa (ou do gestor de recursos).
  const [disponibilidade, setDisponibilidade] = useState<{ atual: Disponibilidade | null } | null>(null);
  const [versaoDisp, setVersaoDisp] = useState(0);

  useEffect(() => {
    api
      .ficha(utilizador.pessoaId)
      .then((f) => setDisponibilidade({ atual: f.disponibilidade }))
      .catch(() => setDisponibilidade(null));
  }, [utilizador.pessoaId, versaoDisp]);

  const recarregar = useCallback(() => {
    api
      .minhasAvaliacoes()
      .then(setMinhas)
      .catch(() => setErro('Não foi possível carregar as tuas respostas.'));
  }, []);

  useEffect(() => {
    Promise.all([api.catalogo(), api.minhasAvaliacoes()])
      .then(([c, m]) => {
        setCatalogo(c);
        setMinhas(m);
        // RF28: retoma na área do rascunho mais recente; senão, a primeira por concluir.
        const porConcluir = m.areas.find((a) => !concluida(a));
        const pedida = areaInicial && c.areas.some((a) => a.id === areaInicial) ? areaInicial : null;
        setAreaId(pedida ?? m.areaParaRetomar ?? porConcluir?.areaCompetenciaId ?? c.areas[0]?.id ?? null);
      })
      .catch(() => setErro('Não foi possível carregar o questionário.'));
  }, [areaInicial]);

  const atuais = useMemo(
    () => new Map<string, AvaliacaoAtual>((minhas?.atuais ?? []).map((a) => [a.competenciaId, a])),
    [minhas],
  );

  if (erro && !catalogo)
    return (
      <div className="page">
        <p className="error" role="alert">
          {erro}
        </p>
      </div>
    );
  if (!catalogo || !minhas) return <p className="sub">A carregar…</p>;

  const area = catalogo.areas.find((a) => a.id === areaId) ?? null;
  const progresso = new Map(minhas.areas.map((p) => [p.areaCompetenciaId, p]));
  const feitas = minhas.areas.filter(concluida).length;
  const desatualizadas = minhas.atuais.filter((a) => a.desatualizada).length;
  const retomar = minhas.areaParaRetomar ? catalogo.areas.find((a) => a.id === minhas.areaParaRetomar) : null;

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>O meu perfil</h1>
          <p>O questionário que antes estava nos Forms, agora parte da app. Responde uma área de cada vez.</p>
        </div>
        <div className="pick-row">
          <a className="btn" href="#/desenvolvimento">
            Certificações e interesses
          </a>
          <a className="btn" href="#/cv">
            Sugestões a partir do CV
          </a>
        </div>
      </div>

      {(retomar || desatualizadas > 0) && (
        <div className="callout-md note">
          {retomar && <p>Tens um rascunho por guardar em {retomar.nome}.</p>}
          {desatualizadas > 0 && (
            <p>
              {desatualizadas === 1
                ? '1 competência foi confirmada'
                : `${desatualizadas} competências foram confirmadas`}{' '}
              há mais de {minhas.limiarFrescuraMeses} meses. Se não mudaram, confirma-as com um clique.
            </p>
          )}
        </div>
      )}

      <Caracterizacao catalogo={catalogo} avisar={avisar} />

      {disponibilidade && (
        <div className="disponibilidade-propria">
          <EditorDisponibilidade
            key={disponibilidade.atual?.atualizadaEm ?? 'nenhuma'}
            pessoaId={utilizador.pessoaId}
            atual={disponibilidade.atual}
            titulo="A tua disponibilidade"
            aoGuardar={() => setVersaoDisp((v) => v + 1)}
            avisar={avisar}
          />
        </div>
      )}

      <h2 className="section-title">Competências</h2>
      <div className="progress">
        <p className="progress-text">
          <strong>
            {feitas} de {minhas.areas.length}
          </strong>
          <span>áreas concluídas</span>
        </p>
        <div
          className="progress-bar"
          role="progressbar"
          aria-label="Áreas concluídas"
          aria-valuemin={0}
          aria-valuemax={minhas.areas.length}
          aria-valuenow={feitas}
        >
          <i
            style={{
              width: `${minhas.areas.length ? Math.round((feitas / minhas.areas.length) * 100) : 0}%`,
            }}
          />
        </div>
      </div>

      <ul className="rail" aria-label="Áreas de competência">
        {catalogo.areas.map((a) => {
          const p = progresso.get(a.id);
          if (!p) return null;
          const parte = p.totalItens ? Math.round((p.respondidos / p.totalItens) * 100) : 0;
          return (
            <li key={a.id}>
              <button
                type="button"
                className="rail-tile"
                aria-pressed={a.id === areaId}
                style={{ ['--share' as string]: `${p.filtro === false ? 100 : parte}%` }}
                onClick={() => setAreaId(a.id)}
              >
                <span className="rail-name">{a.nome}</span>
                <span className="rail-count">
                  {p.filtro === false ? '–' : `${p.respondidos}/${p.totalItens}`}
                </span>
                <span className="rail-meta">{metaDa(p)}</span>
                <span className="rail-bar" />
              </button>
            </li>
          );
        })}
      </ul>

      {area ? (
        <AreaQuestionario
          key={area.id}
          area={area}
          catalogo={catalogo}
          atuais={atuais}
          limiarMeses={minhas.limiarFrescuraMeses}
          aoMudar={recarregar}
          avisar={avisar}
        />
      ) : (
        <div className="empty-state">
          <strong>O catálogo ainda está vazio</strong>
          Quando o gestor de competências acrescentar áreas, aparecem aqui.
        </div>
      )}
    </div>
  );
}
