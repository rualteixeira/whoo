// RF23: entrada com contas da organização e permissões por papel, verificadas na API.
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AREA_FICTICIA } from '../src/modulos/pessoas/dados-ficticios.ts';
import { AREA_B, criarAmbiente, OID, TENANT, type Ambiente } from './ajuda/ambiente.ts';

let amb: Ambiente;
let app: FastifyInstance;

beforeAll(async () => {
  amb = await criarAmbiente();
  app = await amb.criarApp();
});
afterAll(async () => amb?.fechar());

const PEDIDO = { 'x-whoo-pedido': '1' };

describe('sem sessão', () => {
  it.each(['/api/v1/eu', '/api/v1/auditoria', '/api/v1/pessoas/papeis'])(
    'GET %s responde 401',
    async (url) => {
      const r = await app.inject({ method: 'GET', url });
      expect(r.statusCode).toBe(401);
      expect(r.json()).toMatchObject({ erro: { codigo: 'nao_autenticado' } });
    },
  );

  it('a saúde e a configuração do login são públicas', async () => {
    expect((await app.inject({ method: 'GET', url: '/api/v1/saude' })).statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url: '/api/v1/auth/configuracao' })).json()).toEqual({
      entraDisponivel: false,
      simuladoDisponivel: true,
    });
  });

  it('um cookie inventado não dá acesso', async () => {
    const r = await app.inject({
      method: 'GET',
      url: '/api/v1/eu',
      headers: { cookie: 'whoo_sessao=inventado' },
    });
    expect(r.statusCode).toBe(401);
  });
});

describe('entrada', () => {
  it('a sessão usa um cookie HttpOnly e SameSite=Lax', async () => {
    const r = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/simulado',
      headers: PEDIDO,
      payload: { entraOid: OID.colaborador },
    });
    const c = r.cookies.find((k) => k.name === 'whoo_sessao')!;
    expect(c.httpOnly).toBe(true);
    expect(c.sameSite).toBe('Lax');
    expect(c.path).toBe('/');
  });

  it('quem não pertence a nenhuma área não entra', async () => {
    const r = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/simulado',
      headers: PEDIDO,
      payload: { entraOid: OID.foraDaArea },
    });
    expect(r.statusCode).toBe(403);
  });

  it('uma pessoa inativa não entra', async () => {
    const r = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/simulado',
      headers: PEDIDO,
      payload: { entraOid: OID.inativo },
    });
    expect(r.statusCode).toBe(403);
  });

  it('/eu devolve a pessoa, a área, os papéis e a chefia', async () => {
    const cookie = await amb.entrar(app, OID.colaborador);
    const eu = (await app.inject({ method: 'GET', url: '/api/v1/eu', headers: { cookie } })).json();
    expect(eu).toMatchObject({
      nome: 'Ana Exemplo',
      area: { id: AREA_FICTICIA.id },
      papeis: [],
      ehTeamLead: false,
      chefia: { entraOid: OID.teamLead, nome: 'Paula Exemplo' },
    });
  });

  it('o team lead deduz-se da hierarquia (não é um papel guardado)', async () => {
    const cookie = await amb.entrar(app, OID.teamLead);
    const eu = (await app.inject({ method: 'GET', url: '/api/v1/eu', headers: { cookie } })).json();
    expect(eu).toMatchObject({ papeis: [], ehTeamLead: true });
  });

  it('terminar a sessão invalida o cookie', async () => {
    const cookie = await amb.entrar(app, OID.colaborador);
    const sair = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/sair',
      headers: { cookie, ...PEDIDO },
    });
    expect(sair.statusCode).toBe(204);
    expect((await app.inject({ method: 'GET', url: '/api/v1/eu', headers: { cookie } })).statusCode).toBe(
      401,
    );
  });
});

describe('permissões por papel', () => {
  it('um colaborador recebe 403 nas rotas de administração', async () => {
    const cookie = await amb.entrar(app, OID.colaborador);
    for (const url of ['/api/v1/auditoria', '/api/v1/pessoas/papeis']) {
      const r = await app.inject({ method: 'GET', url, headers: { cookie } });
      expect(r.statusCode, url).toBe(403);
      expect(r.json()).toMatchObject({ erro: { codigo: 'sem_permissao' } });
    }
    const sinc = await app.inject({
      method: 'POST',
      url: '/api/v1/pessoas/sincronizacao',
      headers: { cookie, ...PEDIDO },
    });
    expect(sinc.statusCode).toBe(403);
  });

  it('um requisitante também não administra papéis', async () => {
    const cookie = await amb.entrar(app, OID.requisitante);
    const r = await app.inject({ method: 'GET', url: '/api/v1/pessoas/papeis', headers: { cookie } });
    expect(r.statusCode).toBe(403);
  });

  it('o admin vê e gere os papéis da sua área, e só dessa', async () => {
    const cookie = await amb.entrar(app, OID.admin);
    const r = await app.inject({ method: 'GET', url: '/api/v1/pessoas/papeis', headers: { cookie } });
    expect(r.statusCode).toBe(200);
    const oids = (r.json() as { pessoas: { entraOid: string }[] }).pessoas.map((p) => p.entraOid);
    expect(oids).toContain(OID.colaborador);
    expect(oids).not.toContain(OID.colaboradorB);
  });

  it('o admin da área B não consegue mexer numa pessoa da área A', async () => {
    const cookieA = await amb.entrar(app, OID.admin);
    const ana = (
      (
        await app.inject({ method: 'GET', url: '/api/v1/pessoas/papeis', headers: { cookie: cookieA } })
      ).json() as {
        pessoas: { id: string; entraOid: string }[];
      }
    ).pessoas.find((p) => p.entraOid === OID.colaborador)!;
    const cookieB = await amb.entrar(app, OID.adminB);
    const r = await app.inject({
      method: 'PUT',
      url: `/api/v1/pessoas/${ana.id}/papeis/requisitante`,
      headers: { cookie: cookieB, ...PEDIDO },
    });
    expect(r.statusCode).toBe(404);
  });

  it('o admin não retira a si próprio o papel de admin', async () => {
    const cookie = await amb.entrar(app, OID.admin);
    const eu = (await app.inject({ method: 'GET', url: '/api/v1/eu', headers: { cookie } })).json() as {
      pessoaId: string;
    };
    const r = await app.inject({
      method: 'DELETE',
      url: `/api/v1/pessoas/${eu.pessoaId}/papeis/gestor_competencias`,
      headers: { cookie, ...PEDIDO },
    });
    expect(r.statusCode).toBe(409);
  });

  it('dados inválidos dão 400 com o campo', async () => {
    const cookie = await amb.entrar(app, OID.admin);
    const r = await app.inject({
      method: 'PUT',
      url: '/api/v1/pessoas/nao-e-uuid/papeis/papel_inventado',
      headers: { cookie, ...PEDIDO },
    });
    expect(r.statusCode).toBe(400);
    expect(r.json()).toMatchObject({ erro: { codigo: 'pedido_invalido' } });
  });
});

describe('proteção CSRF', () => {
  it('um pedido que muda estado sem o cabeçalho X-Whoo-Pedido é recusado', async () => {
    const cookie = await amb.entrar(app, OID.admin);
    const r = await app.inject({ method: 'POST', url: '/api/v1/pessoas/sincronizacao', headers: { cookie } });
    expect(r.statusCode).toBe(403);
    const login = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/simulado',
      payload: { entraOid: OID.admin },
    });
    expect(login.statusCode).toBe(403);
  });
});

describe('token Bearer do Entra ID (futura app móvel)', () => {
  it('dá o mesmo utilizador que o cookie', async () => {
    const cookie = await amb.entrar(app, OID.colaborador);
    const porCookie = (await app.inject({ method: 'GET', url: '/api/v1/eu', headers: { cookie } })).json();
    const token = await amb.token(OID.colaborador);
    const porToken = await app.inject({
      method: 'GET',
      url: '/api/v1/eu',
      headers: { authorization: `Bearer ${token}` },
    });
    expect(porToken.statusCode).toBe(200);
    expect(porToken.json()).toEqual(porCookie);
  });

  it('as regras de acesso são as mesmas que com cookie', async () => {
    const colaborador = await amb.token(OID.colaborador);
    const admin = await amb.token(OID.admin);
    const negado = await app.inject({
      method: 'GET',
      url: '/api/v1/auditoria',
      headers: { authorization: `Bearer ${colaborador}` },
    });
    expect(negado.statusCode).toBe(403);
    const permitido = await app.inject({
      method: 'GET',
      url: '/api/v1/auditoria',
      headers: { authorization: `Bearer ${admin}` },
    });
    expect(permitido.statusCode).toBe(200);
  });

  it('não precisa do cabeçalho anti-CSRF (não há cookie)', async () => {
    const admin = await amb.token(OID.admin);
    const r = await app.inject({
      method: 'POST',
      url: '/api/v1/pessoas/sincronizacao',
      headers: { authorization: `Bearer ${admin}` },
    });
    expect(r.statusCode).toBe(200);
  });

  it('recusa tokens de outro tenant, para outra aplicação ou mal formados', async () => {
    const outroTenant = await amb.token(OID.admin, { tenant: '99999999-2222-4333-8444-555555555555' });
    const outraApp = await amb.token(OID.admin, { audiencia: 'outra-app' });
    for (const t of [outroTenant, outraApp, 'nao.e.um.jwt']) {
      const r = await app.inject({
        method: 'GET',
        url: '/api/v1/eu',
        headers: { authorization: `Bearer ${t}` },
      });
      expect(r.statusCode).toBe(401);
    }
    expect(TENANT).not.toBe('99999999-2222-4333-8444-555555555555');
  });

  it('um token válido de quem não está em nenhuma área dá 403', async () => {
    const t = await amb.token(OID.foraDaArea);
    const r = await app.inject({
      method: 'GET',
      url: '/api/v1/eu',
      headers: { authorization: `Bearer ${t}` },
    });
    expect(r.statusCode).toBe(403);
  });
});

describe('primeiro admin (D-09)', () => {
  it('quem está em WHOO_ADMIN_INICIAL_OID recebe o papel de admin no login, registado na auditoria', async () => {
    const appComAdmin = await amb.criarApp({ WHOO_ADMIN_INICIAL_OID: OID.colaboradorB });
    const cookie = await amb.entrar(appComAdmin, OID.colaboradorB);
    const eu = (await appComAdmin.inject({ method: 'GET', url: '/api/v1/eu', headers: { cookie } })).json();
    expect(eu).toMatchObject({ area: { id: AREA_B.id }, papeis: ['gestor_competencias'] });
    const auditoria = (
      await appComAdmin.inject({ method: 'GET', url: '/api/v1/auditoria', headers: { cookie } })
    ).json() as { registos: { acao: string; autorTipo: string; entidadeId: string }[] };
    expect(auditoria.registos).toContainEqual(
      expect.objectContaining({ acao: 'papel.atribuido', autorTipo: 'sistema', entidadeId: eu.pessoaId }),
    );
  });
});
