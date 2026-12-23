import { expect, test, type Page } from '@playwright/test';
import { entrarComo, semTransbordo, semViolacoes, TEMAS, usarTema } from './ajuda.ts';

/** Os dois projetos (desktop e telemóvel) partilham a base: cada um altera pessoas diferentes. */
const pessoa = (projeto: string, desktop: string, telemovel: string) =>
  projeto === 'telemovel' ? telemovel : desktop;

async function irPara(page: Page, isMobile: boolean, ligacao: string) {
  if (isMobile) await page.getByRole('button', { name: 'Abrir menu' }).click();
  await page.getByRole('navigation').getByRole('link', { name: ligacao }).click();
}

const resultados = (page: Page) => page.getByRole('table', { name: 'Resultados da pesquisa' });
const estadoPesquisa = (page: Page) => page.getByRole('status').filter({ hasText: 'colaboradores' });

async function procurar(page: Page, competencia: string, minimo: string) {
  await page
    .getByRole('combobox', { name: /^Competência/ })
    .first()
    .selectOption({ label: competencia });
  await page.getByLabel('Mínimo').first().selectOption({ label: minimo });
  await expect(estadoPesquisa(page)).toContainText('correspondem');
}

for (const tema of TEMAS) {
  test.describe(`tema ${tema}`, () => {
    test.beforeEach(async ({ page }) => usarTema(page, tema));

    test('a pesquisa e a ficha cumprem WCAG 2.1 AA', async ({ page, isMobile }) => {
      await entrarComo(page, 'Jorge Exemplo');
      await irPara(page, isMobile, 'Pesquisa');
      await expect(page.getByRole('heading', { name: 'Pesquisa de colaboradores', level: 1 })).toBeVisible();
      await procurar(page, 'Playwright', '2 ou mais');
      await expect(resultados(page)).toBeVisible();
      await semViolacoes(page);
      await semTransbordo(page);

      await resultados(page).getByRole('link').first().click();
      await expect(page.getByRole('table', { name: /^Competências de/ })).toBeVisible();
      await semViolacoes(page);
      await semTransbordo(page);
    });
  });
}

test('E e OU: todas as linhas cumprem as condições; "só validados" nunca acrescenta ninguém', async ({
  page,
  isMobile,
}) => {
  await entrarComo(page, 'Jorge Exemplo');
  await irPara(page, isMobile, 'Pesquisa');
  await procurar(page, 'Playwright', '1 ou mais');
  await page.getByRole('button', { name: 'Acrescentar condição (e)' }).click();
  const segunda = page.getByRole('group', { name: 'E condição 2' });
  await segunda.getByRole('combobox', { name: /^Competência/ }).selectOption({ label: 'Postman' });
  await segunda.getByRole('button', { name: 'Acrescentar alternativa (ou)' }).click();
  await segunda.getByRole('combobox', { name: /^Ou competência/ }).selectOption({ label: 'REST Assured' });
  await expect(estadoPesquisa(page)).toContainText('correspondem');

  // A pesquisa corre 250 ms depois de cada alteração: espera pelo resultado das duas condições.
  const linhas = resultados(page).getByRole('row');
  let n = 0;
  await expect(async () => {
    const textos = (await linhas.allTextContents()).slice(1);
    n = textos.length;
    expect(n).toBeGreaterThan(0);
    for (const t of textos) {
      expect(t).toContain('Playwright');
      expect(t).toMatch(/Postman|REST Assured/);
    }
    const estado = (await estadoPesquisa(page).textContent()) ?? '';
    expect(Number(estado.split(' ')[0])).toBe(n);
  }).toPass();

  await page.getByText('Só validados').click();
  await expect(async () => {
    const texto = (await estadoPesquisa(page).textContent()) ?? '';
    expect(Number(texto.split(' ')[0])).toBeLessThanOrEqual(n);
  }).toPass();
});

test('um colaborador não vê a pesquisa, nem pelo endereço', async ({ page, isMobile }) => {
  await entrarComo(page, 'Ana Exemplo');
  if (isMobile) await page.getByRole('button', { name: 'Abrir menu' }).click();
  await expect(page.getByRole('link', { name: 'Pesquisa' })).toHaveCount(0);
  await page.goto('/#/pesquisa');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Olá, Ana');
});

test('um team lead pesquisa só na sua equipa', async ({ page, isMobile }) => {
  await entrarComo(page, 'Paula Exemplo');
  await irPara(page, isMobile, 'Pesquisa');
  await expect(estadoPesquisa(page)).toContainText('de 5 colaboradores');
  await expect(estadoPesquisa(page)).toContainText('Vês só a tua equipa');
});

test('a chefia direta valida um nível na ficha (RF05)', async ({ page, isMobile }, info) => {
  const nome = pessoa(info.project.name, 'Sofia Exemplo', 'Joana Exemplo');
  await entrarComo(page, 'Paula Exemplo');
  await irPara(page, isMobile, 'Pesquisa');
  await resultados(page).getByRole('link', { name: nome }).click();
  await expect(page.getByRole('heading', { name: nome, level: 1 })).toBeVisible();
  const tabela = page.getByRole('table', { name: `Competências de ${nome}` });
  const validados = await tabela.getByText('Validado', { exact: true }).count();
  const botao = tabela.getByRole('button', { name: /^Validar / }).first();
  const rotulo = (await botao.getAttribute('aria-label'))!;
  await botao.click();
  await expect(page.getByRole('status').filter({ hasText: 'validado.' })).toBeVisible();
  await expect(tabela.getByText('Validado', { exact: true })).toHaveCount(validados + 1);
  await expect(tabela.getByRole('button', { name: rotulo })).toHaveCount(0);
});

test('cada pessoa declara a sua disponibilidade em "O meu perfil" (D-03)', async ({
  page,
  isMobile,
}, info) => {
  const nome = pessoa(info.project.name, 'Carla Exemplo', 'Pedro Exemplo');
  await entrarComo(page, nome);
  await irPara(page, isMobile, 'O meu perfil');
  const form = page.getByRole('form', { name: 'A tua disponibilidade' });
  await form.getByLabel('Em projeto').check();
  await form.getByLabel('Até (vazio: sem data de fim)').fill('2027-06-30');
  await form.getByRole('button', { name: 'Guardar disponibilidade' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Disponibilidade guardada.' })).toBeVisible();
  await expect(form).toContainText('Em projeto até 30 de junho de 2027');
});

test('o gestor de recursos altera a disponibilidade de outra pessoa na ficha', async ({
  page,
  isMobile,
}, info) => {
  const nome = pessoa(info.project.name, 'Diogo Exemplo', 'Filipe Exemplo');
  await entrarComo(page, 'Luísa Exemplo');
  await irPara(page, isMobile, 'Pesquisa');
  await resultados(page).getByRole('link', { name: nome }).click();
  const form = page.getByRole('form', { name: 'Disponibilidade' });
  await form.getByLabel('Indisponível').check();
  await form.getByRole('button', { name: 'Guardar disponibilidade' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Disponibilidade guardada.' })).toBeVisible();
  await expect(form).toContainText('pelo gestor de recursos');
});
