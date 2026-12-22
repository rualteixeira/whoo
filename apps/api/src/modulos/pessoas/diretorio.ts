/** Uma pessoa como vem do diretório da organização (Entra ID, via Microsoft Graph). */
export interface PessoaDiretorio {
  entraOid: string;
  nome: string;
  email: string | null;
  cargo: string | null;
  /** Uma só chefia direta (regra 12). Null só no topo da organização. */
  chefiaEntraOid: string | null;
  /** Conta ativa no Entra. */
  ativo: boolean;
}

/**
 * Fonte das pessoas e da hierarquia. A implementação real usa o Microsoft Graph; em
 * desenvolvimento e testes usa-se a simulada, com dados fictícios.
 */
export interface DiretorioPessoas {
  /** O responsável e todas as pessoas abaixo dele, a qualquer profundidade (D-15). */
  listarAbaixoDe(responsavelEntraOid: string): Promise<PessoaDiretorio[]>;
}
