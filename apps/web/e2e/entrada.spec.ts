import { expect, test } from '@playwright/test';
import { entrarComo, semTransbordo, semViolacoes, TEMAS, usarTema } from './ajuda.ts';

for (const tema of TEMAS) {
  test.describe(`tema ${tema}`, () => {
    test.beforeEach(async ({ page }) => usarTema(page, tema));

    test('o ecrã de entrada cumpre WCAG 2.1 AA', async ({ page }) => {
      await page.goto('/');
      await expect(page.getByRole('heading', { name: 'Entrar no Whoo' })).toBeVisible();
      await expect(page.locator('html')).toHaveAttribute('data-theme', tema === 'escuro' ? 'dark' : 'light');
      await expect(page.getByLabel('Entrar como')).toBeEnabled();
      await semViolacoes(page);
      await semTransbordo(page);
    });

    test('depois de entrar, o início cumpre WCAG 2.1 AA', async ({ page }) => {
      await entrarComo(page, 'Ana Exemplo');
      await expect(page.getByText('Paula Exemplo')).toBeVisible();
      await semViolacoes(page);
      await semTransbordo(page);
    });

    test('a página de papéis do admin cumpre WCAG 2.1 AA', async ({ page, isMobile }) => {
      await entrarComo(page, 'Teresa Exemplo');
      if (isMobile) await page.getByRole('button', { name: 'Abrir menu' }).click();
      await page.getByRole('link', { name: 'Papéis' }).click();
      await expect(page.getByRole('heading', { name: 'Papéis', level: 1 })).toBeVisible();
      await expect(page.getByRole('row', { name: /Ana Exemplo/ })).toBeVisible();
      await semViolacoes(page);
      await semTransbordo(page);
    });
  });
}

test('o login fica e termina-se a sessão', async ({ page, isMobile }) => {
  await entrarComo(page, 'Ana Exemplo');
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Olá, Ana');
  if (isMobile) await page.getByRole('button', { name: 'Abrir menu' }).click();
  await page.getByRole('button', { name: 'Terminar sessão' }).click();
  await expect(page.getByRole('heading', { name: 'Entrar no Whoo' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Entrar no Whoo' })).toBeVisible();
});

test('um colaborador não vê a gestão de papéis, nem pelo endereço', async ({ page, isMobile }) => {
  await entrarComo(page, 'Ana Exemplo');
  if (isMobile) await page.getByRole('button', { name: 'Abrir menu' }).click();
  await expect(page.getByRole('link', { name: 'Papéis' })).toHaveCount(0);
  await page.goto('/#/papeis');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Olá, Ana');
});

test('o admin atribui um papel e a interface confirma', async ({ page, isMobile }) => {
  await entrarComo(page, 'Teresa Exemplo');
  if (isMobile) await page.getByRole('button', { name: 'Abrir menu' }).click();
  await page.getByRole('link', { name: 'Papéis' }).click();
  const linha = page.getByRole('row', { name: /Sofia Exemplo/ });
  const botao = linha.getByRole('button', { name: 'Gestor de recursos' });
  const antes = await botao.getAttribute('aria-pressed');
  await botao.click();
  await expect(botao).toHaveAttribute('aria-pressed', antes === 'true' ? 'false' : 'true');
  await expect(page.getByRole('status').filter({ hasText: 'auditoria' })).toBeVisible();
});

test('navegação só com teclado: saltar para o conteúdo e menu', async ({ page, isMobile }) => {
  await entrarComo(page, 'Teresa Exemplo');
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Olá, Teresa');
  await page.keyboard.press('Tab');
  const saltar = page.getByRole('link', { name: 'Saltar para o conteúdo' });
  await expect(saltar).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#conteudo')).toBeFocused();
  // O resto da navegação faz-se com Tab e Enter (no telemóvel, abrindo primeiro o menu).
  if (isMobile) {
    await page.getByRole('button', { name: 'Abrir menu' }).focus();
    await page.keyboard.press('Enter');
  }
  await page.getByRole('link', { name: 'Papéis' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Papéis', level: 1 })).toBeVisible();
  await expect(page.locator('#conteudo')).toBeFocused();
});

test('no telemóvel o menu abre e fecha com o botão', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'Só no tamanho de telemóvel.');
  await entrarComo(page, 'Teresa Exemplo');
  const botao = page.getByRole('button', { name: 'Abrir menu' });
  await expect(page.getByRole('link', { name: 'Papéis' })).toBeHidden();
  await botao.click();
  await expect(page.getByRole('button', { name: 'Fechar menu' })).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('link', { name: 'Papéis' })).toBeVisible();
  // Sem barra de deslocamento horizontal a 375 px.
  const largura = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(largura).toBeLessThanOrEqual(375);
});
