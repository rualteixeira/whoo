import {
  Criado,
  Desenvolvimento,
  GuardarCertificacao,
  GuardarDisponibilidadePedido,
  ListaPartilha,
  MinhasCertificacoes,
  GuardarPerfilPedido,
  ListaChefias,
  ListaPessoasComPapeis,
  Papel,
  Perfil,
  ResultadoSincronizacao,
  Uuid,
} from '@whoo/contracts';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { analisar, exigirUtilizador, type Dependencias } from '../../http.ts';
import {
  alterarCertificacao,
  apagarCertificacao,
  criarCertificacao,
  guardarDesenvolvimento,
  listarPartilha,
  minhasCertificacoes,
  obterDesenvolvimento,
} from './desenvolvimento.ts';
import { guardarDisponibilidade } from './disponibilidade.ts';
import { listarChefias } from './hierarquia.ts';
import { guardarMeuPerfil, obterMeuPerfil } from './perfil.ts';
import { atribuirPapel, listarPessoasComPapeis, retirarPapel, sincronizarAPedido } from './servico.ts';

const ParamsPapel = z.object({ pessoaId: Uuid, papel: Papel });

export async function rotasPessoas(api: FastifyInstance, d: Dependencias) {
  api.get('/pessoas/papeis', async (req) =>
    ListaPessoasComPapeis.parse(await listarPessoasComPapeis(d.pool, exigirUtilizador(req))),
  );

  api.put('/pessoas/:pessoaId/papeis/:papel', async (req, reply) => {
    const u = exigirUtilizador(req);
    const { pessoaId, papel } = analisar(ParamsPapel, req.params);
    await atribuirPapel(d.pool, u, pessoaId, papel);
    return reply.status(204).send();
  });

  api.delete('/pessoas/:pessoaId/papeis/:papel', async (req, reply) => {
    const u = exigirUtilizador(req);
    const { pessoaId, papel } = analisar(ParamsPapel, req.params);
    await retirarPapel(d.pool, u, pessoaId, papel);
    return reply.status(204).send();
  });

  // RF01: a caracterização é sempre da própria pessoa (o ID vem da sessão).
  api.get('/eu/perfil', async (req) => Perfil.parse(await obterMeuPerfil(d.pool, exigirUtilizador(req))));
  api.put('/eu/perfil', async (req) =>
    Perfil.parse(
      await guardarMeuPerfil(d.pool, exigirUtilizador(req), analisar(GuardarPerfilPedido, req.body)),
    ),
  );

  // RF29: certificações do próprio.
  api.get('/eu/certificacoes', async (req) =>
    MinhasCertificacoes.parse(await minhasCertificacoes(d.pool, exigirUtilizador(req))),
  );
  api.post('/eu/certificacoes', async (req, reply) => {
    const u = exigirUtilizador(req);
    const criada = await criarCertificacao(d.pool, u, analisar(GuardarCertificacao, req.body));
    return reply.status(201).send(Criado.parse(criada));
  });
  api.put('/eu/certificacoes/:id', async (req, reply) => {
    const u = exigirUtilizador(req);
    const { id } = analisar(z.object({ id: Uuid }), req.params);
    await alterarCertificacao(d.pool, u, id, analisar(GuardarCertificacao, req.body));
    return reply.status(204).send();
  });
  api.delete('/eu/certificacoes/:id', async (req, reply) => {
    const u = exigirUtilizador(req);
    const { id } = analisar(z.object({ id: Uuid }), req.params);
    await apagarCertificacao(d.pool, u, id);
    return reply.status(204).send();
  });

  // RF30 e F05: interesses, funções futuras e idiomas do próprio.
  api.get('/eu/desenvolvimento', async (req) =>
    Desenvolvimento.parse(await obterDesenvolvimento(d.pool, exigirUtilizador(req))),
  );
  api.put('/eu/desenvolvimento', async (req) =>
    Desenvolvimento.parse(
      await guardarDesenvolvimento(d.pool, exigirUtilizador(req), analisar(Desenvolvimento, req.body)),
    ),
  );
  // RF30: quem pode dar formação ou mentoria.
  api.get('/partilha', async (req) =>
    ListaPartilha.parse(await listarPartilha(d.pool, exigirUtilizador(req))),
  );

  // RF32: chefias com equipa, para o filtro da pesquisa.
  api.get('/pessoas/chefias', async (req) =>
    ListaChefias.parse(await listarChefias(d.pool, exigirUtilizador(req))),
  );

  // D-03: disponibilidade declarada pela pessoa ou pelo gestor de recursos.
  api.put('/pessoas/:pessoaId/disponibilidade', async (req, reply) => {
    const u = exigirUtilizador(req);
    const { pessoaId } = analisar(z.object({ pessoaId: Uuid }), req.params);
    await guardarDisponibilidade(d.pool, u, pessoaId, analisar(GuardarDisponibilidadePedido, req.body));
    return reply.status(204).send();
  });

  api.post('/pessoas/sincronizacao', async (req) =>
    ResultadoSincronizacao.parse(await sincronizarAPedido(d.pool, d.diretorio, exigirUtilizador(req))),
  );
}
