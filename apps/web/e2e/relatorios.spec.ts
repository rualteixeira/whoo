import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { entrarComo, semTransbordo, semViolacoes, TEMAS, usarTema } from './ajuda.ts';

async function irPara(page: Page, isMobile: boolean, ligacao: string) {
  if (isMobile) await page.getByRole('button', { name: 'Abrir menu' }).click();
  await page.getByRole('navigation').getByRole('link', { name: ligacao }).click();
}

/** O valor de um cartão do resumo, pelo início do rótulo. */
const valorDe = async (page: Page, rotulo: RegExp) =>
  Number(
    await page
      .getByRole('list', { name: 'Resumo' })
      .getByRole('listitem')
      .filter({ hasText: rotulo })
      .locator('.stat-value')
      .textContent(),
  );

/** Clica num botão de exportação e devolve o nome e o conteúdo do ficheiro. */
async function exportar(page: Page, grupo: string, botao: 'Exportar CSV' | 'Exportar Excel') {
  const espera = page.waitForEvent('download');
  await page.getByRole('group', { name: grupo }).getByRole('button', { name: botao }).click();
  const d = await espera;
  return { nome: d.suggestedFilename(), conteudo: await readFile((await d.path())!) };
}

for (const tema of TEMAS) {
  test.describe(`tema ${tema}`, () => {
    test.beforeEach(async ({ page }) => usarTema(page, tema));

    test('Mapa de competências e Indicadores de pedidos cumprem WCAG 2.1 AA', async ({ page, isMobile }) => {
      await entrarComo(page, 'Teresa Exemplo');
      await irPara(page, isMobile, 'Mapa de competências');
      await expect(page.getByRole('heading', { name: 'Mapa de competências', level: 1 })).toBeVisible();
      await page.locator('.mapa-area > summary').first().click();
      await expect(page.locator('.mapa-area[open] table').first()).toBeVisible();
      await semViolacoes(page);
      await semTransbordo(page);

      await irPara(page, isMobile, 'Indicadores de pedidos');
      await expect(page.getByRole('heading', { name: 'Indicadores de pedidos', level: 1 })).toBeVisible();
      await expect(page.getByRole('list', { name: 'Resumo' })).toBeVisible();
      await semViolacoes(page);
      await semTransbordo(page);
    });
  });
}

test('RF20: o mapa mostra contagens por nível, sem nomes, e as lacunas mudam com os limiares', async ({
  page,
}) => {
  await entrarComo(page, 'Teresa Exemplo');
  await page.goto('/#/mapa');
  await expect(page.getByText('Toda a área.', { exact: false })).toBeVisible();
  await expect(page.getByText('Não serve para avaliação de desempenho.')).toBeVisible();
  await expect(page.getByRole('list', { name: 'Resumo' })).toBeVisible();
  const lacunas3 = await valorDe(page, /^\d+Lacunas/);

  await page.getByLabel('Nível mínimo').selectOption({ label: '4 ou mais' });
  await expect(page.getByText(/Lacunas: menos de 2 pessoas com nível 4 ou mais/)).toBeVisible();
  expect(await valorDe(page, /^\d+Lacunas/)).toBeGreaterThanOrEqual(lacunas3);

  // Uma área aberta: só números e nenhuma ligação para pessoas.
  const area = page.locator('.mapa-area').first();
  await area.locator('summary').click();
  const tabela = area.getByRole('table').first();
  await expect(tabela.getByRole('columnheader', { name: 'Nível 0' })).toBeVisible();
  await expect(tabela.getByRole('columnheader', { name: 'N/A' })).toBeVisible();
  await expect(tabela.getByRole('columnheader', { name: 'Sem resposta' })).toBeVisible();
  await expect(tabela.getByRole('link')).toHaveCount(0);

  // "Só lacunas" deixa só as linhas assinaladas como lacuna.
  await page.getByLabel('Só lacunas').check();
  const linhas = area.getByRole('table').first().getByRole('row');
  const n = await linhas.count();
  for (let i = 1; i < n; i++) await expect(linhas.nth(i)).toContainText('Lacuna');

  // Mínimo de pessoas inválido: avisa e não pede nada.
  await page.getByLabel('Mínimo de pessoas').fill('0');
  await expect(page.getByRole('alert')).toHaveText('Indica um número de pessoas entre 1 e 100.');
});

test('RF20: por função, e um team lead vê só a sua equipa', async ({ page }) => {
  await entrarComo(page, 'Teresa Exemplo');
  await page.goto('/#/mapa');
  const porFuncao = page.getByRole('table', { name: 'Pessoas, respostas e lacunas por função atual' });
  await expect(porFuncao).toBeVisible();
  const total = await valorDe(page, /^\d+Pessoas/);
  await page.getByLabel('Função atual').selectOption({ index: 1 });
  await expect(page.getByText(/^Pessoas \(/)).toBeVisible();
  expect(await valorDe(page, /^\d+Pessoas/)).toBeLessThanOrEqual(total);

  await page.context().clearCookies();
  await entrarComo(page, 'Paula Exemplo');
  await page.goto('/#/mapa');
  await expect(page.getByText('A tua equipa.', { exact: false })).toBeVisible();
  expect(await valorDe(page, /^\d+Pessoas/)).toBe(5);
});

test('RF20: um colaborador sem papel nem equipa não vê o mapa nem os indicadores', async ({ page }) => {
  await entrarComo(page, 'Marta Exemplo');
  await expect(page.getByRole('link', { name: 'Mapa de competências' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Indicadores de pedidos' })).toHaveCount(0);
  await page.goto('/#/mapa');
  await expect(page.getByRole('heading', { name: 'Mapa de competências' })).toHaveCount(0);
  await page.goto('/#/indicadores');
  await expect(page.getByRole('heading', { name: 'Indicadores de pedidos' })).toHaveCount(0);
});

test('RF21: indicadores por período', async ({ page }) => {
  await entrarComo(page, 'Luísa Exemplo');
  await page.goto('/#/indicadores');
  const resumo = page.getByRole('list', { name: 'Resumo' });
  await expect(resumo.getByText('Taxa de satisfação')).toBeVisible();
  await expect(resumo.getByText(/^Tempo até satisfazer \(mediana\)/)).toBeVisible();

  await page.getByLabel('Criados a partir de').fill('2000-01-01');
  await page.getByLabel('Criados até').fill('2000-01-31');
  await expect(page.getByText('Não foram criados pedidos neste período.')).toBeVisible();
  expect(await valorDe(page, /Pedidos criados no período/)).toBe(0);

  await page.getByLabel('Criados até').fill('1999-12-31');
  await expect(page.getByRole('alert')).toHaveText('A data inicial tem de ser anterior à final.');
  await page.getByRole('button', { name: 'Todo o período' }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('RF22: exportar perfis em atraso para CSV e o mapa para Excel', async ({ page }) => {
  await entrarComo(page, 'Paula Exemplo');
  await page.goto('/#/atraso');
  await expect(page.getByRole('table', { name: 'Perfis em atraso' })).toBeVisible();
  const csv = await exportar(page, 'Exportar perfis em atraso', 'Exportar CSV');
  expect(csv.nome).toMatch(/^whoo-atraso-\d{4}-\d{2}-\d{2}\.csv$/);
  const texto = csv.conteudo.toString('utf8');
  expect(texto.startsWith('\uFEFFColaborador;Chefia;Estado;')).toBe(true);
  expect(texto).toContain('Joana Exemplo');
  expect(texto).not.toContain('Rui Exemplo');

  await page.goto('/#/mapa');
  await expect(page.getByRole('list', { name: 'Resumo' })).toBeVisible();
  const xlsx = await exportar(page, 'Exportar mapa de competências', 'Exportar Excel');
  expect(xlsx.nome).toMatch(/^whoo-mapa-\d{4}-\d{2}-\d{2}\.xlsx$/);
  expect(xlsx.conteudo.subarray(0, 2).toString('latin1')).toBe('PK');
});

test('RF22: exportar os resultados da pesquisa, com a mesma pesquisa', async ({ page }) => {
  await entrarComo(page, 'Jorge Exemplo');
  await page.goto('/#/pesquisa');
  await page
    .getByRole('combobox', { name: /^Competência/ })
    .first()
    .selectOption({ label: 'Playwright' });
  await page.getByLabel('Mínimo').first().selectOption({ label: '3 ou mais' });
  const estado = page.getByRole('status').filter({ hasText: 'colaboradores' });
  await expect(estado).toContainText('correspondem');
  const total = Number((await estado.textContent())!.match(/\d+/)![0]);

  const csv = await exportar(page, 'Exportar resultados da pesquisa', 'Exportar CSV');
  expect(csv.nome).toMatch(/^whoo-pesquisa-\d{4}-\d{2}-\d{2}\.csv$/);
  const linhas = csv.conteudo.toString('utf8').trim().split('\r\n');
  expect(linhas).toHaveLength(total + 1);
  for (const l of linhas.slice(1)) expect(l).toMatch(/Playwright: [34]/);
});
