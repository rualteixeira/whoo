import { ErroApi, RespostaErro } from '@whoo/contracts';

/**
 * RF22: pede o ficheiro à API (que verifica as permissões e regista a exportação) e entrega-o
 * ao browser. Com `corpo` é POST (a pesquisa); sem corpo é GET.
 */
export async function baixar(caminho: string, corpo?: unknown): Promise<void> {
  const resposta = await window.fetch(`/api/v1${caminho}`, {
    method: corpo === undefined ? 'GET' : 'POST',
    credentials: 'include',
    headers: {
      'x-whoo-pedido': '1',
      ...(corpo !== undefined && { 'content-type': 'application/json' }),
    },
    ...(corpo !== undefined && { body: JSON.stringify(corpo) }),
  });
  if (!resposta.ok) {
    const erro = RespostaErro.safeParse(await resposta.json().catch(() => null));
    if (erro.success) throw new ErroApi(resposta.status, erro.data.erro.codigo, erro.data.erro.mensagem);
    throw new ErroApi(resposta.status, 'erro_interno', 'Resposta inesperada do servidor.');
  }
  const nome =
    /filename="([^"]+)"/.exec(resposta.headers.get('content-disposition') ?? '')?.[1] ?? 'whoo-exportacao';
  const url = URL.createObjectURL(await resposta.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = nome;
  document.body.append(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
