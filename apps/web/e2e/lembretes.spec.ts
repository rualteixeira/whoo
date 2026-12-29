import { expect, test, type Page } from '@playwright/test';
import { entrarComo, semTransbordo, semViolacoes, TEMAS, usarTema } from './ajuda.ts';

async function irPara(page: Page, isMobile: boolean, ligacao: string) {
  if (isMobile) await page.getByRole('button', { name: 'Abrir menu' }).click();
  await page.getByRole('navigation').getByRole('link', { name: ligacao }).click();
}

const contagem = (page: Page) => page.getByRole('status').filter({ hasText: /para rever|em dia/ });

for (const tema of TEMAS) {
  test.describe(`tema ${tema}`, () => {
    test.beforeEach(async ({ page }) => usarTema(page, tema));

    test('Rever, Perfis em atraso e Notificações cumprem WCAG 2.1 AA', async ({ page, isMobile }) => {
      // A Ana tem o perfil fictício com mais de 4 meses.
      await entrarComo(page, 'Ana Exemplo');
      await expect(page.getByText(/^Tens \d+ competências por rever\./)).toBeVisible();
      await page.getByRole('link', { name: 'Rever agora' }).click();
      await expect(page.getByRole('heading', { name: 'Rever competências', level: 1 })).toBeVisible();
      await expect(page.getByRole('table', { name: 'Competências para rever' })).toBeVisible();
      await semViolacoes(page);
      await semTransbordo(page);

      await page.context().clearCookies();
      await entrarComo(page, 'Paula Exemplo');
      await irPara(page, isMobile, 'Perfis em atraso');
      await expect(page.getByRole('heading', { name: 'Perfis em atraso', level: 1 })).toBeVisible();
      await expect(page.getByRole('table', { name: 'Perfis em atraso' })).toBeVisible();
      await semViolacoes(page);
      await semTransbordo(page);

      await page.context().clearCookies();
      await entrarComo(page, 'Teresa Exemplo');
      await irPara(page, isMobile, 'Notificações');
      await expect(page.getByRole('table', { name: 'Registo das notificações' })).toBeVisible();
      await semViolacoes(page);
      await semTransbordo(page);
    });
  });
}

test('RF17 e RF18: confirmar uma competência na revisão é um só clique', async ({ page }) => {
  await entrarComo(page, 'Joana Exemplo');
  await page.goto('/#/rever');
  await expect(contagem(page)).toContainText(/\d+ competências? para rever\./);
  const antes = Number((await contagem(page).textContent())!.match(/\d+/)![0]);
  const botao = page.getByRole('button', { name: /^Confirmar / }).first();
  const rotulo = (await botao.getAttribute('aria-label'))!;
  await botao.click();
  await expect(page.getByRole('button', { name: rotulo, exact: true })).toHaveCount(0);
  if (antes > 1) await expect(contagem(page)).toContainText(`${antes - 1} competência`);
  else await expect(contagem(page)).toHaveText('Está tudo em dia.');
});

test('RF17: "Alterar" abre o questionário na área da competência', async ({ page }) => {
  await entrarComo(page, 'Ana Exemplo');
  await page.goto('/#/rever');
  const tabela = page.getByRole('table', { name: 'Competências para rever' });
  const linha = tabela.getByRole('row').nth(1);
  const area = (await linha.locator('.sub').first().textContent())!.trim();
  await linha.getByRole('link', { name: /^(Alterar|Responder)/ }).click();
  await expect(page).toHaveURL(/#\/perfil\/[0-9a-f-]{36}$/);
  await expect(page.getByRole('heading', { name: area }).first()).toBeVisible();
});

test('RF19: a chefia vê a sua equipa, só com contagens e o aviso', async ({ page, isMobile }) => {
  await entrarComo(page, 'Paula Exemplo');
  await irPara(page, isMobile, 'Perfis em atraso');
  await expect(page.getByText('Não serve para avaliação de desempenho.')).toBeVisible();
  const tabela = page.getByRole('table', { name: 'Perfis em atraso' });
  for (const nome of ['Ana Exemplo', 'Sofia Exemplo', 'Carla Exemplo', 'Pedro Exemplo', 'Joana Exemplo'])
    await expect(tabela.getByRole('link', { name: nome, exact: true })).toBeVisible();
  await expect(tabela.getByRole('link', { name: 'Rui Exemplo' })).toHaveCount(0);
  await expect(tabela.getByText('Em atraso', { exact: true }).first()).toBeVisible();
});

test('RF19: um colaborador sem equipa não vê os perfis em atraso', async ({ page }) => {
  await entrarComo(page, 'Sofia Exemplo');
  await expect(page.getByRole('link', { name: 'Perfis em atraso' })).toHaveCount(0);
  await page.goto('/#/atraso');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Olá, Sofia');
});

test('RF18 e RF32: o admin corre os lembretes e vê o registo simulado', async ({ page, isMobile }) => {
  await entrarComo(page, 'Teresa Exemplo');
  await irPara(page, isMobile, 'Notificações');
  await expect(page.getByText(/Teams e email estão simulados/)).toBeVisible();
  const tabela = page.getByRole('table', { name: 'Registo das notificações' });
  await expect(tabela.getByText('Lembrete trimestral').first()).toBeVisible();
  await expect(tabela.getByText('Cópia ao team lead').first()).toBeVisible();
  await page.getByRole('button', { name: 'Correr lembretes agora' }).click();
  await expect(page.getByRole('status').filter({ hasText: /criadas?/ })).toBeVisible();
});
