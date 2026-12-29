import type { Papel, ResultadoSincronizacao } from '@whoo/contracts';
import type pg from 'pg';
import {
  AREA_FICTICIA,
  ORGANIZACAO_FICTICIA,
  RESPONSAVEL_FICTICIO,
} from '../modulos/pessoas/dados-ficticios.ts';
import { carregarCatalogoFicticio } from '../modulos/catalogo/dados-ficticios.ts';
import { gerarLembretes } from '../modulos/notificacoes/servico.ts';
import { criarDiretorioSimulado } from '../modulos/pessoas/diretorio-simulado.ts';
import { atribuirPapeisPeloSistema, sincronizarArea } from '../modulos/pessoas/servico.ts';
import { criarArea } from './areas.ts';
import { carregarAvaliacoesFicticias } from './avaliacoes-ficticias.ts';
import { carregarDesenvolvimentoFicticio } from './desenvolvimento-ficticio.ts';
import { carregarPedidosFicticios } from './pedidos-ficticios.ts';

/**
 * Área fictícia + sincronização com o diretório simulado + papéis fictícios + catálogo fictício
 * + avaliações, validações, perfis e disponibilidades fictícios + pedidos fictícios
 * + certificações, interesses e propostas fictícios + lembretes do trimestre.
 */
export async function carregarDadosFicticios(
  urlMigrador: string,
  pool: pg.Pool,
): Promise<ResultadoSincronizacao> {
  await criarArea(urlMigrador, { ...AREA_FICTICIA, responsavelEntraOid: RESPONSAVEL_FICTICIO });
  const r = await sincronizarArea(pool, criarDiretorioSimulado(), AREA_FICTICIA.id);
  const papeis = new Map<string, Papel[]>(
    ORGANIZACAO_FICTICIA.filter((p) => p.papeis.length).map((p) => [p.entraOid, p.papeis]),
  );
  await atribuirPapeisPeloSistema(pool, AREA_FICTICIA.id, papeis);
  await carregarCatalogoFicticio(pool, AREA_FICTICIA.id);
  await carregarAvaliacoesFicticias(pool, AREA_FICTICIA.id);
  await carregarPedidosFicticios(pool, AREA_FICTICIA.id);
  await carregarDesenvolvimentoFicticio(pool, AREA_FICTICIA.id);
  // Lembretes do trimestre para os perfis fictícios desatualizados (não duplica).
  await gerarLembretes(pool, AREA_FICTICIA.id);
  return r;
}
