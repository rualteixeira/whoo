import {
  caminhosExportacao,
  ErroApi,
  NOMES_ESTADO_PERFIL,
  type EstadoPerfil,
  type RelatorioAtraso,
} from '@whoo/contracts';
import { useEffect, useState } from 'react';
import { api } from '../../api.ts';
import { Exportar } from '../../componentes/Exportar.tsx';
import { ha } from '../../formato.ts';

const CLASSES: Record<EstadoPerfil, string> = {
  em_atraso: 'tag tag-warn',
  sem_respostas: 'tag tag-line',
  em_dia: 'tag',
};

/** RF19 e D-13: quem tem o perfil em atraso. Só contagens e datas, nunca níveis. */
export function PerfisEmAtraso() {
  const [r, setR] = useState<RelatorioAtraso | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    api
      .perfisEmAtraso()
      .then(setR)
      .catch((e: unknown) =>
        setErro(e instanceof ErroApi ? e.message : 'Não foi possível carregar o relatório.'),
      );
  }, []);

  const conta = (e: EstadoPerfil) => r?.pessoas.filter((p) => p.estado === e).length ?? 0;

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Perfis em atraso</h1>
          <p>
            {r?.ambito === 'equipa' ? 'A tua equipa.' : 'Toda a área.'} Para ajudar a manter os perfis em dia.
          </p>
        </div>
        {r && r.pessoas.length > 0 && (
          <Exportar rotulo="Exportar perfis em atraso" caminho={(f) => caminhosExportacao.atraso(f)} />
        )}
      </div>

      <div className="callout-md warn">
        <p>
          <strong>Não serve para avaliação de desempenho.</strong> Este relatório só mostra se o perfil está
          atualizado, para poderes lembrar a pessoa. Os níveis não aparecem aqui.
        </p>
      </div>

      {erro && (
        <p className="error" role="alert">
          {erro}
        </p>
      )}
      {!r && !erro && <p className="sub">A carregar…</p>}

      {r && (
        <>
          <ul className="stats" aria-label="Resumo">
            <li className="stat">
              <span className="stat-value">{conta('em_atraso')}</span>
              <span className="stat-label">
                Em atraso (alguma competência com mais de {r.limiarFrescuraMeses} meses)
              </span>
            </li>
            <li className="stat">
              <span className="stat-value">{conta('sem_respostas')}</span>
              <span className="stat-label">Sem respostas</span>
            </li>
            <li className="stat">
              <span className="stat-value">{conta('em_dia')}</span>
              <span className="stat-label">Em dia</span>
            </li>
          </ul>
          {r.pessoas.length === 0 ? (
            <div className="empty-state">
              <strong>Ninguém para mostrar</strong>
              Não há pessoas na tua equipa.
            </div>
          ) : (
            <div
              className="table-wrap"
              role="region"
              aria-label="Perfis (desliza para o lado)"
              // Uma região que desliza tem de receber foco pelo teclado (axe: scrollable-region-focusable).
              // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
              tabIndex={0}
            >
              <table className="table tabela-cartoes">
                <caption className="sr-only">Perfis em atraso</caption>
                <thead>
                  <tr>
                    <th scope="col">Colaborador</th>
                    <th scope="col">Estado</th>
                    <th scope="col">Por confirmar</th>
                    <th scope="col">Respondidas</th>
                    <th scope="col">Última revisão</th>
                  </tr>
                </thead>
                <tbody>
                  {r.pessoas.map((p) => (
                    <tr key={p.pessoa.pessoaId}>
                      <td>
                        <a href={`#/pessoa/${p.pessoa.pessoaId}`}>{p.pessoa.nome}</a>
                        {r.ambito === 'area' && p.chefia && <div className="sub">Team lead: {p.chefia}</div>}
                      </td>
                      <td data-rotulo="Estado">
                        <span className={CLASSES[p.estado]}>{NOMES_ESTADO_PERFIL[p.estado]}</span>
                      </td>
                      <td data-rotulo="Por confirmar">{p.desatualizadas}</td>
                      <td data-rotulo="Respondidas">{p.respondidas}</td>
                      <td data-rotulo="Última revisão">{p.ultimaRevisao ? ha(p.ultimaRevisao) : 'Nunca'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="sub">
            Cada pessoa recebe um lembrete por trimestre só com o que está por confirmar, e a chefia direta
            recebe uma cópia.
          </p>
        </>
      )}
    </div>
  );
}
