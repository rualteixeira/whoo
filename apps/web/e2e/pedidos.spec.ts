import { expect, test, type Page } from '@playwright/test';
import { entrarComo, semTransbordo, semViolacoes, TEMAS, usarTema } from './ajuda.ts';

async function irPara(page: Page, isMobile: boolean, ligacao: string) {
  if (isMobile) await page.getByRole('button', { name: 'Abrir menu' }).click();
  await page.getByRole('navigation').getByRole('link', { name: ligacao }).click();
}

/** Troca de pessoa sem passar pelo menu. */
async function trocarPara(page: Page, nome: string) {
  await page.context().clearCookies();
  await entrarComo(page, nome);
}

const estadoLista = (page: Page) => page.getByRole('status').filter({ hasText: /pedidos?\./ });

/** Cria um pedido pelo formulário e fica no detalhe dele. */
async function criarPedido(page: Page, isMobile: boolean, cliente: string, pessoas: string) {
  await irPara(page, isMobile, 'Pedidos de recursos');
  await page.getByRole('link', { name: 'Novo pedido' }).click();
  await expect(page.getByRole('heading', { name: 'Novo pedido de recursos', level: 1 })).toBeVisible();
  await page.getByLabel('Cliente').fill(cliente);
  await page.getByLabel('Oportunidade ou projeto').fill('Regressão e2e');
  await page.getByRole('combobox', { name: /^Competência/ }).selectOption({ label: 'Playwright' });
  await page.getByLabel('Mínimo').selectOption({ label: '2 ou mais' });
  await page.getByLabel('Número de pessoas').fill(pessoas);
  await page.getByLabel('Duração (meses)').fill('3');
  await page.getByRole('button', { name: 'Registar pedido' }).click();
  await expect(page.getByRole('heading', { name: `${cliente} · Regressão e2e`, level: 1 })).toBeVisible();
}

for (const tema of TEMAS) {
  test.describe(`tema ${tema}`, () => {
    test.beforeEach(async ({ page }) => usarTema(page, tema));

    test('lista, detalhe e novo pedido cumprem WCAG 2.1 AA', async ({ page, isMobile }) => {
      await entrarComo(page, 'Luísa Exemplo');
      await irPara(page, isMobile, 'Pedidos de recursos');
      await expect(page.getByRole('heading', { name: 'Pedidos de recursos', level: 1 })).toBeVisible();
      await expect(estadoLista(page)).toBeVisible();
      await semViolacoes(page);
      await semTransbordo(page);

      await page.getByRole('link', { name: 'Seguradora Exemplo · Testes de API' }).click();
      await expect(page.getByRole('table', { name: /^Candidatos propostos/ })).toBeVisible();
      await expect(page.getByRole('table', { name: /^Candidatos sugeridos/ })).toBeVisible();
      await semViolacoes(page);
      await semTransbordo(page);

      await page.goto('/#/pedidos/novo');
      await expect(page.getByRole('combobox', { name: /^Competência/ })).toBeVisible();
      await semViolacoes(page);
      await semTransbordo(page);
    });
  });
}

test('RF11 a RF14: criar, propor, atribuir; só fica satisfeito com todas as vagas', async ({
  page,
  isMobile,
}, info) => {
  const cliente = `Cliente E2E ${info.project.name}`;
  await entrarComo(page, 'Jorge Exemplo');
  await criarPedido(page, isMobile, cliente, '2');
  await expect(page.getByText('Aberto', { exact: true })).toBeVisible();

  // RF12: propõe os dois primeiros sugeridos. A primeira proposta passa o pedido a em avaliação.
  const sugeridos = page.getByRole('table', { name: /^Candidatos sugeridos/ });
  await expect(sugeridos).toBeVisible();
  for (let i = 0; i < 2; i++) {
    await sugeridos
      .getByRole('button', { name: /^Propor / })
      .first()
      .click();
    await expect(page.getByRole('table', { name: /^Candidatos propostos/ }).getByRole('row')).toHaveCount(
      i + 2,
    );
  }
  await expect(page.getByText('Em avaliação', { exact: true }).first()).toBeVisible();
  // O requisitante propõe, mas não decide (D-08).
  await expect(page.getByRole('button', { name: /^Atribuir / })).toHaveCount(0);
  const endereco = page.url();

  await trocarPara(page, 'Luísa Exemplo');
  await page.goto(endereco);
  const resumo = page.getByRole('complementary');
  await page
    .getByRole('button', { name: /^Atribuir / })
    .first()
    .click();
  await expect(resumo.getByText('1 de 2 atribuídas')).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 }).locator('..').getByText('Em avaliação')).toBeVisible();

  await page
    .getByRole('button', { name: /^Atribuir / })
    .first()
    .click();
  await expect(resumo.getByText('2 de 2 atribuídas')).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 }).locator('..').getByText('Satisfeito')).toBeVisible();
  await expect(resumo.getByText('O pedido passou a satisfeito (Luísa Exemplo).')).toBeVisible();
  // Um pedido satisfeito não aceita mais decisões nem se fecha.
  await expect(page.getByRole('button', { name: 'Fechar sem satisfação' })).toHaveCount(0);
});

test('RF15: fechar sem satisfação exige motivo', async ({ page, isMobile }, info) => {
  const cliente = `Fecho E2E ${info.project.name}`;
  await entrarComo(page, 'Luísa Exemplo');
  await criarPedido(page, isMobile, cliente, '1');
  await page.getByRole('button', { name: 'Fechar sem satisfação' }).click();
  await expect(page.getByRole('alert')).toHaveText('Indica o motivo.');
  await page.getByLabel('Motivo do fecho').fill('O cliente cancelou a oportunidade.');
  await page.getByRole('button', { name: 'Fechar sem satisfação' }).click();
  await expect(page.getByText('Motivo: O cliente cancelou a oportunidade.').first()).toBeVisible();
  await expect(
    page.getByRole('heading', { level: 1 }).locator('..').getByText('Fechado sem satisfação'),
  ).toBeVisible();
});

test('RF16: o percurso filtra por estado e mostra as contagens', async ({ page, isMobile }) => {
  await entrarComo(page, 'Jorge Exemplo');
  await irPara(page, isMobile, 'Pedidos de recursos');
  const percurso = page.getByRole('group', { name: 'Estado do pedido' });
  const satisfeitos = percurso.getByRole('button', { name: /^Satisfeitos/ });
  const n = Number(await satisfeitos.locator('.pipe-count').textContent());
  expect(n).toBeGreaterThanOrEqual(1);
  await satisfeitos.click();
  await expect(satisfeitos).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('list', { name: 'Pedidos' }).getByRole('listitem')).toHaveCount(n);
  await expect(estadoLista(page)).toHaveText(n === 1 ? '1 pedido.' : `${n} pedidos.`);

  await page.getByLabel('Colaborador atribuído').selectOption({ label: 'Carla Exemplo' });
  await expect(page.getByRole('link', { name: 'Operadora Fictícia' })).toBeVisible();
});

test('RF13: propor alguém a partir da ficha', async ({ page, isMobile }, info) => {
  const pessoa = info.project.name === 'telemovel' ? 'Pedro Exemplo' : 'Ana Exemplo';
  await entrarComo(page, 'Jorge Exemplo');
  await irPara(page, isMobile, 'Pesquisa');
  await page.getByRole('link', { name: pessoa, exact: true }).click();
  const proposta = page.getByRole('complementary');
  const escolha = proposta.getByLabel('Pedido');
  await expect(escolha.locator('option')).not.toHaveCount(0);
  await escolha.selectOption({ label: 'Banco Fictício · Regressão do homebanking' });
  await expect(escolha.locator('option:checked')).toHaveText('Banco Fictício · Regressão do homebanking');
  await proposta.getByRole('button', { name: 'Propor esta pessoa' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'proposto para' })).toHaveText(
    `${pessoa} proposto para Banco Fictício · Regressão do homebanking.`,
  );
});

test('um colaborador sem papel não vê os pedidos', async ({ page, isMobile }) => {
  await entrarComo(page, 'Ana Exemplo');
  if (isMobile) await page.getByRole('button', { name: 'Abrir menu' }).click();
  await expect(page.getByRole('navigation').getByRole('link', { name: 'Pedidos de recursos' })).toHaveCount(
    0,
  );
  await page.goto('/#/pedidos');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Olá, Ana');
});
