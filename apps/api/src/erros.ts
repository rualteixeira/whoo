import type { CodigoErro } from '@whoo/contracts';

export class ErroHttp extends Error {
  readonly estado: number;
  readonly codigo: CodigoErro;
  constructor(estado: number, codigo: CodigoErro, mensagem: string) {
    super(mensagem);
    this.name = 'ErroHttp';
    this.estado = estado;
    this.codigo = codigo;
  }
}

export const erros = {
  naoAutenticado: () => new ErroHttp(401, 'nao_autenticado', 'Inicia sessão para continuar.'),
  semPermissao: (mensagem = 'Não tens permissão para esta ação.') =>
    new ErroHttp(403, 'sem_permissao', mensagem),
  naoEncontrado: (mensagem = 'Não encontrado.') => new ErroHttp(404, 'nao_encontrado', mensagem),
  conflito: (mensagem: string) => new ErroHttp(409, 'conflito', mensagem),
  pedidoInvalido: (mensagem: string) => new ErroHttp(400, 'pedido_invalido', mensagem),
};
