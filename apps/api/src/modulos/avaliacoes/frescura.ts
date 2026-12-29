// Regra 9 e D-04: uma competência fica desatualizada quando a última confirmação é anterior a este limite.
// Uma só definição para o perfil, a pesquisa, os lembretes e os relatórios. Conta em UTC, como o
// trimestre dos lembretes, para o resultado não depender do fuso horário do servidor.

/**
 * O instante `meses` meses antes de `agora`, à mesma hora. Se o mês de destino for mais curto, fica no
 * último dia dele (31 de maio dá 28 de fevereiro): o `setUTCMonth` sozinho saltaria para março.
 */
export function limiteFrescura(meses: number, agora: Date = new Date()): Date {
  const d = new Date(agora);
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() - meses);
  const diasDoMes = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(agora.getUTCDate(), diasDoMes));
  return d;
}
