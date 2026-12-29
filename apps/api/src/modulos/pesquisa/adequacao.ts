// Regras da pesquisa que não precisam da base de dados: a adequação de uma pessoa às condições
// (RF07, RF09, D-33) e as competências mais fortes quando não há condições.
import { margem, type Minimo } from '@whoo/contracts';
import type { Atual, Validacao } from '../avaliacoes/servico.ts';
import type { InfoCompetencia } from '../catalogo/servico.ts';

/** Bónus por nível validado, para desempatar a adequação (RF09). */
export const BONUS_VALIDADO = 0.5;
/** Sem condições, mostra-se as competências mais fortes de cada pessoa. */
export const MAIS_FORTES = 3;

/** Uma alternativa de uma condição, já com a competência canónica (RF06, RF26). */
export interface AlternativaCanonica {
  canonicaId: string;
  minimo: Minimo;
}

export interface Adequacao {
  /** A soma, por condição, dos níveis acima do mínimo, mais o bónus se estiver validado. */
  pontos: number;
  /** As competências que cumpriram, pela ordem das condições e sem repetidas. */
  encontradas: string[];
}

/**
 * D-33: em cada condição (E) conta a melhor alternativa (OU) que a pessoa cumpre. Devolve null se a
 * pessoa falha alguma condição. Sem resposta e N/A nunca cumprem (regras 3 e 4).
 */
export function avaliarCondicoes(
  condicoes: readonly (readonly AlternativaCanonica[])[],
  atuais: Map<string, Atual>,
  validacoes: Map<string, Validacao>,
  soValidados: boolean,
): Adequacao | null {
  let pontos = 0;
  const encontradas: string[] = [];
  for (const alternativas of condicoes) {
    let melhor: { canonicaId: string; pontos: number } | null = null;
    for (const a of alternativas) {
      const atual = atuais.get(a.canonicaId);
      if (!atual) continue; // sem resposta não cumpre (regra 4)
      const validada = validacoes.has(a.canonicaId);
      if (soValidados && !validada) continue;
      const m = margem(atual.valor, a.minimo); // N/A nunca cumpre (regra 3)
      if (m === null) continue;
      const p = m + (validada ? BONUS_VALIDADO : 0);
      if (!melhor || p > melhor.pontos) melhor = { canonicaId: a.canonicaId, pontos: p };
    }
    if (!melhor) return null;
    pontos += melhor.pontos;
    if (!encontradas.includes(melhor.canonicaId)) encontradas.push(melhor.canonicaId);
  }
  return { pontos, encontradas };
}

const nivelDe = (a: Atual) => (a.valor.tipo === 'nivel' ? a.valor.nivel : 0);

/**
 * Sem condições: as competências ativas com nível acima de 0, da mais forte para a mais fraca; no
 * mesmo nível, a validada primeiro e depois pelo nome.
 */
export function maisFortes(
  atuais: Map<string, Atual>,
  validacoes: Map<string, Validacao>,
  info: Map<string, InfoCompetencia>,
): Atual[] {
  const nome = (a: Atual) => info.get(a.canonicaId)?.nome ?? '';
  return [...atuais.values()]
    .filter(
      (a) => a.valor.tipo === 'nivel' && a.valor.nivel > 0 && info.get(a.canonicaId)?.estado === 'ativa',
    )
    .sort(
      (a, b) =>
        nivelDe(b) - nivelDe(a) ||
        Number(validacoes.has(b.canonicaId)) - Number(validacoes.has(a.canonicaId)) ||
        nome(a).localeCompare(nome(b), 'pt-PT'),
    )
    .slice(0, MAIS_FORTES);
}
