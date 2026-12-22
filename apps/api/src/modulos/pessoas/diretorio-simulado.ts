import { ORGANIZACAO_FICTICIA } from './dados-ficticios.ts';
import type { DiretorioPessoas, PessoaDiretorio } from './diretorio.ts';

/** Diretório simulado: percorre uma organização em memória como o adaptador do Graph percorre o Entra. */
export function criarDiretorioSimulado(
  organizacao: readonly PessoaDiretorio[] = ORGANIZACAO_FICTICIA,
): DiretorioPessoas {
  return {
    async listarAbaixoDe(responsavel) {
      const porOid = new Map(organizacao.map((p) => [p.entraOid, p]));
      const raiz = porOid.get(responsavel);
      if (!raiz) return [];
      const resultado: PessoaDiretorio[] = [];
      const fila = [raiz];
      const vistos = new Set<string>();
      while (fila.length) {
        const atual = fila.shift()!;
        if (vistos.has(atual.entraOid)) continue;
        vistos.add(atual.entraOid);
        resultado.push(copiar(atual));
        for (const p of organizacao) if (p.chefiaEntraOid === atual.entraOid) fila.push(p);
      }
      return resultado;
    },
  };
}

const copiar = (p: PessoaDiretorio): PessoaDiretorio => ({
  entraOid: p.entraOid,
  nome: p.nome,
  email: p.email,
  cargo: p.cargo,
  chefiaEntraOid: p.chefiaEntraOid,
  ativo: p.ativo,
});
