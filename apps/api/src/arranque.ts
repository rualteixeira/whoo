import { criarProvedorEntra, criarVerificadorToken } from './acesso/entra.ts';
import { criarPool } from './bd/contexto.ts';
import type { Config } from './config.ts';
import type { Dependencias } from './http.ts';
import { criarCanalDesligado, criarCanalSimulado } from './modulos/notificacoes/canal.ts';
import { criarDiretorioGraph } from './modulos/pessoas/diretorio-graph.ts';
import { criarDiretorioSimulado } from './modulos/pessoas/diretorio-simulado.ts';
import type { DiretorioPessoas } from './modulos/pessoas/diretorio.ts';

/** Monta as dependências reais ou simuladas conforme a configuração (já validada por lerConfig). */
export function criarDependencias(config: Config): Dependencias {
  let diretorio: DiretorioPessoas;
  if (config.diretorio === 'graph') {
    if (!config.entra) throw new Error('O diretório Graph precisa da configuração ENTRA_*.');
    diretorio = criarDiretorioGraph(config.entra);
  } else {
    diretorio = criarDiretorioSimulado();
  }
  return {
    config,
    pool: criarPool(config.urlBd),
    diretorio,
    provedorEntra: config.entra ? criarProvedorEntra(config.entra) : null,
    verificadorToken: config.entra ? criarVerificadorToken(config.entra) : null,
    canal: config.notificacoes === 'simulado' ? criarCanalSimulado() : criarCanalDesligado(),
  };
}
