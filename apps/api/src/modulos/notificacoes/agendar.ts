// Agendar uma notificação na caixa de saída, na transação de quem a provoca. Os outros módulos
// (pedidos) chamam estas funções; o envio acontece depois (servico.ts).
import type { Transacao } from '../../bd/contexto.ts';
import { notificacao, type TIPOS_NOTIFICACAO } from '../../bd/esquema.ts';

/** Quantas competências se nomeiam no texto; as restantes contam-se. */
const NOMES_NO_TEXTO = 8;

export function listaDeNomes(nomes: readonly string[]): string {
  const vistos = [...new Set(nomes)];
  const primeiros = vistos.slice(0, NOMES_NO_TEXTO).join(', ');
  const resto = vistos.length - NOMES_NO_TEXTO;
  return resto > 0 ? `${primeiros} e mais ${resto}` : primeiros;
}

export interface NovaNotificacao {
  areaId: string;
  tipo: (typeof TIPOS_NOTIFICACAO)[number];
  destinatarioId: string;
  sobreId?: string | null;
  referencia: string;
  competenciaIds?: readonly string[];
  assunto: string;
  texto: string;
}

/** Acrescenta uma notificação; se já existir (mesmo tipo, pessoa e referência), não faz nada. */
export async function agendar(tx: Transacao, n: NovaNotificacao): Promise<boolean> {
  const r = await tx.bd
    .insert(notificacao)
    .values({
      areaId: n.areaId,
      tipo: n.tipo,
      destinatarioId: n.destinatarioId,
      sobreId: n.sobreId ?? null,
      referencia: n.referencia,
      competenciaIds: [...new Set(n.competenciaIds ?? [])],
      assunto: n.assunto,
      texto: n.texto,
      estado: 'pendente',
    })
    .onConflictDoNothing()
    .returning({ id: notificacao.id });
  return r.length > 0;
}

/** RF18: ao ser proposta para um pedido, a pessoa recebe um convite para rever o que foi pedido. */
export function agendarConviteProposta(
  tx: Transacao,
  d: {
    areaId: string;
    atribuicaoId: string;
    pessoaId: string;
    tituloPedido: string;
    competencias: readonly { id: string; nome: string }[];
  },
) {
  return agendar(tx, {
    areaId: d.areaId,
    tipo: 'convite_proposta',
    destinatarioId: d.pessoaId,
    referencia: d.atribuicaoId,
    competenciaIds: d.competencias.map((c) => c.id),
    assunto: 'Foste proposto para um pedido de recursos',
    texto:
      `Foste proposto para «${d.tituloPedido}». Em 2 minutos, confirma ou corrige as competências ` +
      `pedidas: ${listaDeNomes(d.competencias.map((c) => c.nome))}.`,
  });
}
