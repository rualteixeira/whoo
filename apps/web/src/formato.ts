import type { Disponibilidade, Minimo, ResumoPedido } from '@whoo/contracts';

const DIA = 24 * 60 * 60 * 1000;

/** "hoje", "há 3 dias", "há 2 meses": a idade de uma confirmação. */
export function ha(iso: string, agora = new Date()): string {
  const dias = Math.floor((agora.getTime() - new Date(iso).getTime()) / DIA);
  if (dias < 1) return 'hoje';
  if (dias === 1) return 'ontem';
  if (dias < 30) return `há ${dias} dias`;
  // De 30 a 31 dias, a divisão dá 0: nunca "há 0 meses".
  const meses = Math.max(1, Math.floor(dias / 30.44));
  if (meses < 12) return meses === 1 ? 'há 1 mês' : `há ${meses} meses`;
  const anos = Math.floor(meses / 12);
  return anos === 1 ? 'há 1 ano' : `há ${anos} anos`;
}

export function dataCurta(iso: string): string {
  return new Date(iso).toLocaleDateString('pt-PT', { day: 'numeric', month: 'short', year: 'numeric' });
}

/** Uma data sem hora (AAAA-MM-DD), sem a deslocar pelo fuso horário. */
export function dia(data: string): string {
  return new Date(`${data}T00:00:00Z`).toLocaleDateString('pt-PT', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

/** D-03: sem declaração diz isso mesmo; nunca se presume "disponível" (regra 4). */
export function textoDisponibilidade(d: Disponibilidade | null): string {
  if (!d) return 'Sem informação';
  if (d.estado === 'indisponivel') return 'Indisponível';
  if (d.estado === 'disponivel') return d.data ? `Disponível a partir de ${dia(d.data)}` : 'Disponível já';
  return d.data ? `Em projeto até ${dia(d.data)}` : 'Em projeto, sem data de fim';
}

/** A data de hoje, ou daqui a uns meses, em AAAA-MM-DD. */
export function dataDaqui(meses = 0, agora = new Date()): string {
  const d = new Date(Date.UTC(agora.getFullYear(), agora.getMonth() + meses, agora.getDate()));
  return d.toISOString().slice(0, 10);
}

export function hora(iso: string): string {
  return new Date(iso).toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' });
}

/** "Playwright 3 ou mais", "Inglês B2 ou mais", "Postman, qualquer nível". */
export function textoMinimo(nome: string, m: Minimo): string {
  if (m.tipo === 'cefr') return m.cefr === 'C2' ? `${nome} C2` : `${nome} ${m.cefr} ou mais`;
  if (m.nivel === 0) return `${nome}, qualquer nível`;
  return m.nivel === 4 ? `${nome} 4` : `${nome} ${m.nivel} ou mais`;
}

/** Cliente e oportunidade (D-10: pelo menos um dos dois existe). */
export function tituloPedido(p: Pick<ResumoPedido, 'cliente' | 'oportunidade'>): string {
  return [p.cliente, p.oportunidade].filter(Boolean).join(' · ');
}

export const meses = (n: number) => (n === 1 ? '1 mês' : `${n} meses`);
