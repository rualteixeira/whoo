import type { DiretorioPessoas, PessoaDiretorio } from './diretorio.ts';

/**
 * Diretório real: Microsoft Graph com credenciais da aplicação (client credentials).
 * Precisa da permissão de aplicação User.Read.All com consentimento de administrador.
 * AINDA NÃO TESTADO CONTRA O GRAPH REAL: só com respostas simuladas.
 */
export interface OpcoesGraph {
  tenantId: string;
  clientId: string;
  clientSecret: string;
  fetch?: typeof fetch;
  urlGraph?: string;
  urlLogin?: string;
}

interface UtilizadorGraph {
  id: string;
  displayName: string | null;
  mail: string | null;
  userPrincipalName?: string | null;
  jobTitle: string | null;
  accountEnabled: boolean | null;
  '@odata.type'?: string;
}

const CAMPOS = 'id,displayName,mail,userPrincipalName,jobTitle,accountEnabled';

export function criarDiretorioGraph(o: OpcoesGraph): DiretorioPessoas {
  const f = o.fetch ?? fetch;
  const urlGraph = o.urlGraph ?? 'https://graph.microsoft.com/v1.0';
  const urlLogin = o.urlLogin ?? 'https://login.microsoftonline.com';
  let token: { valor: string; expira: number } | null = null;

  async function obterToken(): Promise<string> {
    if (token && token.expira > Date.now() + 60_000) return token.valor;
    const corpo = new URLSearchParams({
      client_id: o.clientId,
      client_secret: o.clientSecret,
      scope: 'https://graph.microsoft.com/.default',
      grant_type: 'client_credentials',
    });
    const r = await f(`${urlLogin}/${encodeURIComponent(o.tenantId)}/oauth2/v2.0/token`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: corpo,
    });
    if (!r.ok) throw new Error(`Graph: falhou a obtenção do token (HTTP ${r.status}).`);
    const j = (await r.json()) as { access_token: string; expires_in: number };
    token = { valor: j.access_token, expira: Date.now() + j.expires_in * 1000 };
    return token.valor;
  }

  async function obter<T>(caminhoOuUrl: string): Promise<T | null> {
    const url = caminhoOuUrl.startsWith('http') ? caminhoOuUrl : urlGraph + caminhoOuUrl;
    const r = await f(url, { headers: { authorization: `Bearer ${await obterToken()}` } });
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`Graph: HTTP ${r.status} em ${new URL(url).pathname}.`);
    return (await r.json()) as T;
  }

  async function subordinados(oid: string): Promise<UtilizadorGraph[]> {
    const lista: UtilizadorGraph[] = [];
    let url: string | null =
      `/users/${encodeURIComponent(oid)}/directReports/microsoft.graph.user?$select=${CAMPOS}&$top=999`;
    while (url) {
      const pagina: { value: UtilizadorGraph[]; '@odata.nextLink'?: string } | null = await obter(url);
      if (!pagina) break;
      lista.push(...pagina.value);
      url = pagina['@odata.nextLink'] ?? null;
    }
    return lista;
  }

  const converter = (u: UtilizadorGraph, chefia: string | null): PessoaDiretorio => ({
    entraOid: u.id,
    nome: u.displayName ?? '(sem nome)',
    email: u.mail ?? u.userPrincipalName ?? null,
    cargo: u.jobTitle,
    chefiaEntraOid: chefia,
    ativo: u.accountEnabled !== false,
  });

  return {
    async listarAbaixoDe(responsavel) {
      const raiz = await obter<UtilizadorGraph>(
        `/users/${encodeURIComponent(responsavel)}?$select=${CAMPOS}`,
      );
      if (!raiz) return [];
      const chefiaRaiz = await obter<{ id: string }>(
        `/users/${encodeURIComponent(responsavel)}/manager?$select=id`,
      );
      const resultado: PessoaDiretorio[] = [converter(raiz, chefiaRaiz?.id ?? null)];
      const vistos = new Set([raiz.id]);
      const fila = [raiz.id];
      while (fila.length) {
        const chefia = fila.shift()!;
        for (const s of await subordinados(chefia)) {
          if (vistos.has(s.id)) continue;
          vistos.add(s.id);
          resultado.push(converter(s, chefia));
          fila.push(s.id);
        }
      }
      return resultado;
    },
  };
}
