// Regra 9 e D-04: uma competência fica desatualizada quando a última confirmação é anterior a este limite.
// Uma só definição para o perfil, a pesquisa, os lembretes e os relatórios. Conta em UTC, como o
// trimestre dos lembretes, para o resultado não depender do fuso horário do servidor.

/** O instante `meses` meses antes de `agora`. */
export function limiteFrescura(meses: number, agora: Date = new Date()): Date {
  const d = new Date(agora);
  d.setUTCMonth(d.getUTCMonth() - meses);
  return d;
}
