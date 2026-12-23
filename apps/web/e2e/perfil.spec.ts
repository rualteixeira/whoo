import { expect, test, type Page } from '@playwright/test';
import { entrarComo, semTransbordo, semViolacoes, TEMAS, usarTema } from './ajuda.ts';

/** Os dois projetos (desktop e telemóvel) partilham a base: cada um usa pessoas diferentes. */
const pessoa = (projeto: string, desktop: string, telemovel: string) =>
  projeto === 'telemovel' ? telemovel : desktop;

async function irPara(page: Page, isMobile: boolean, ligacao: string) {
  if (isMobile) await page.getByRole('button', { name: 'Abrir menu' }).click();
  await page.getByRole('navigation').getByRole('link', { name: ligacao }).click();
}

const tile = (page: Page, nome: string) =>
  page.getByRole('list', { name: 'Áreas de competência' }).getByRole('button', { name: new RegExp(nome) });

/**
 * Abre uma área e confirma que ficou escolhida. No telemóvel a faixa de áreas desliza com
 * encaixe (scroll-snap): depois de o Playwright a deslizar, o encaixe pode mexê-la antes do clique.
 */
async function abrirArea(page: Page, nome: string, questionario = true) {
  await expect(async () => {
    await tile(page, nome).click();
    await expect(tile(page, nome)).toHaveAttribute('aria-pressed', 'true', { timeout: 1000 });
  }).toPass();
  if (!questionario) return;
  // Sob carga, um clique pode ter caído numa área vizinha: só se responde com a área certa aberta.
  await expect(page.getByRole('heading', { level: 2 }).filter({ hasText: nome })).toHaveCount(1);
  await expect(tile(page, nome)).toHaveAttribute('aria-pressed', 'true');
}

for (const tema of TEMAS) {
  test.describe(`tema ${tema}`, () => {
    test.beforeEach(async ({ page }) => usarTema(page, tema));

    test('o meu perfil cumpre WCAG 2.1 AA', async ({ page, isMobile }) => {
      await entrarComo(page, 'Ana Exemplo');
      await irPara(page, isMobile, 'O meu perfil');
      await expect(page.getByRole('heading', { name: 'O meu perfil', level: 1 })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Caracterização profissional' })).toBeVisible();
      await abrirArea(page, 'Automação de Testes');
      await page.getByRole('radio', { name: 'Sim' }).check();
      await expect(page.getByRole('radiogroup', { name: 'Playwright' })).toBeVisible();
      await semViolacoes(page);
      await semTransbordo(page);
    });

    test('o catálogo cumpre WCAG 2.1 AA', async ({ page, isMobile }) => {
      await entrarComo(page, 'Teresa Exemplo');
      await irPara(page, isMobile, 'Catálogo');
      await expect(page.getByRole('heading', { name: 'Catálogo', level: 1 })).toBeVisible();
      await abrirArea(page, 'Automação de Testes', false);
      await page.getByRole('button', { name: /Gerir Playwright/ }).click();
      await semViolacoes(page);
      await semTransbordo(page);
    });
  });
}

test('responder a uma área: rascunho, retoma, guardar e confirmar num clique', async ({
  page,
  isMobile,
}, info) => {
  await entrarComo(page, pessoa(info.project.name, 'Rui Exemplo', 'Marta Exemplo'));
  await irPara(page, isMobile, 'O meu perfil');
  await abrirArea(page, 'Automação de Testes');
  await page.getByRole('radio', { name: 'Sim' }).check();
  await page.getByRole('radiogroup', { name: 'Playwright' }).getByRole('radio', { name: '3' }).check();
  await page.getByRole('radiogroup', { name: 'Selenium' }).getByRole('radio', { name: 'N/A' }).check();
  await expect(page.getByText(/Rascunho guardado às/)).toBeVisible();

  // RF28: sair e voltar retoma o rascunho na mesma área.
  await page.reload();
  await expect(page.getByText(/Tens um rascunho por guardar em Automação de Testes/)).toBeVisible();
  await expect(tile(page, 'Automação de Testes')).toHaveAttribute('aria-pressed', 'true');
  await expect(
    page.getByRole('radiogroup', { name: 'Playwright' }).getByRole('radio', { name: '3' }),
  ).toBeChecked();
  await expect(
    page.getByRole('radiogroup', { name: 'Selenium' }).getByRole('radio', { name: 'N/A' }),
  ).toBeChecked();
  // Sem resposta fica sem resposta (regra 4): nenhum valor marcado no Cypress.
  await expect(
    page.getByRole('radiogroup', { name: 'Cypress' }).getByRole('radio', { checked: true }),
  ).toHaveCount(0);

  await page.getByRole('button', { name: 'Guardar área' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Área guardada' })).toBeVisible();
  await expect(tile(page, 'Automação de Testes')).toContainText('2/6');
  // N/A continua N/A depois de guardar (regra 3).
  await expect(page.getByText('Guardado: N/A')).toBeVisible();

  // RF17: confirmar sem editar é um clique.
  await page.getByRole('button', { name: 'Confirmar 3 em Playwright' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Playwright: nível confirmado.' })).toBeVisible();
  await page.getByText('Histórico', { exact: false }).first().click();
  await expect(page.getByRole('listitem').filter({ hasText: 'confirmação' })).toHaveCount(1);
});

test('"Não" no filtro fecha a área e grava sem pedir itens', async ({ page, isMobile }, info) => {
  await entrarComo(page, pessoa(info.project.name, 'Tiago Exemplo', 'Miguel Exemplo'));
  await irPara(page, isMobile, 'O meu perfil');
  await abrirArea(page, 'API e Integração');
  await page.getByRole('radio', { name: 'Não' }).check();
  await expect(page.getByText('Sem experiência nesta área')).toBeVisible();
  await page.getByRole('button', { name: 'Guardar área' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Área guardada: sem experiência.' })).toBeVisible();
  await expect(tile(page, 'API e Integração')).toContainText('–');
  await expect(tile(page, 'API e Integração')).toContainText('Sem experiência');
});

test('os idiomas não têm filtro e usam A1 a C2, sem N/A', async ({ page, isMobile }, info) => {
  await entrarComo(page, pessoa(info.project.name, 'Rita Exemplo', 'Inês Exemplo'));
  await irPara(page, isMobile, 'O meu perfil');
  await abrirArea(page, 'Idiomas');
  await expect(page.getByRole('group', { name: /Tens conhecimentos/ })).toHaveCount(0);
  const ingles = page.getByRole('radiogroup', { name: 'Inglês' });
  await expect(ingles.locator('label')).toHaveText(['A1', 'A2', 'B1', 'B2', 'C1', 'C2']);
  await expect(ingles.getByRole('radio', { name: 'N/A' })).toHaveCount(0);
  await ingles.getByRole('radio', { name: 'B2' }).check();
  await page.getByRole('button', { name: 'Guardar área' }).click();
  await expect(page.getByText('Guardado: B2')).toBeVisible();
});

test('a caracterização guarda e deixa em branco o que não foi respondido', async ({
  page,
  isMobile,
}, info) => {
  await entrarComo(page, pessoa(info.project.name, 'André Exemplo', 'Beatriz Exemplo'));
  await irPara(page, isMobile, 'O meu perfil');
  await page.getByLabel('Função atual').selectOption({ label: 'Test Lead' });
  await page.getByLabel('Anos em TI').fill('8');
  await page.getByRole('button', { name: 'Guardar caracterização' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Caracterização guardada.' })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Função atual')).toHaveValue(/.+/);
  await expect(page.getByLabel('Anos em TI')).toHaveValue('8');
  await expect(page.getByLabel('Qualidade e testes')).toHaveValue('');
});

test('uma área criada no catálogo aparece no questionário sem mudar código', async ({
  page,
  isMobile,
}, info) => {
  const codigo = info.project.name === 'telemovel' ? '81' : '80';
  const nomeArea = `Área nova ${codigo}`;
  await entrarComo(page, 'Teresa Exemplo');
  await irPara(page, isMobile, 'Catálogo');
  const nova = page.getByRole('form', { name: 'Nova área de competência' });
  await nova.getByLabel('Código').fill(codigo);
  await nova.getByLabel('Nome').fill(nomeArea);
  await nova.getByRole('button', { name: 'Criar área' }).click();
  await expect(page.getByRole('status').filter({ hasText: `Área ${nomeArea} criada.` })).toBeVisible();

  await page
    .getByRole('list', { name: 'Áreas de competência' })
    .getByRole('button', { name: new RegExp(nomeArea) })
    .click();
  await page.getByLabel('Novo grupo (pergunta do questionário)').fill('Práticas novas');
  await page.getByRole('button', { name: 'Criar grupo' }).click();
  await expect(page.getByRole('group', { name: 'Práticas novas' })).toBeVisible();
  const grupo = page.getByRole('group', { name: 'Práticas novas' });
  await grupo.getByLabel('Nova competência').fill(`Competência ${codigo}`);
  await grupo.getByRole('button', { name: 'Acrescentar', exact: true }).click();
  await expect(grupo.getByRole('listitem').filter({ hasText: `Competência ${codigo}` })).toHaveCount(1);

  await irPara(page, isMobile, 'O meu perfil');
  await abrirArea(page, nomeArea);
  await page.getByRole('radio', { name: 'Sim' }).check();
  await expect(page.getByRole('radiogroup', { name: `Competência ${codigo}` })).toBeVisible();
});

test('um colaborador não vê o catálogo de gestão, nem pelo endereço', async ({ page, isMobile }) => {
  await entrarComo(page, 'Ana Exemplo');
  if (isMobile) await page.getByRole('button', { name: 'Abrir menu' }).click();
  await expect(page.getByRole('link', { name: 'Catálogo' })).toHaveCount(0);
  await page.goto('/#/catalogo');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Olá, Ana');
});
