import { expect, test, type Page } from '@playwright/test';
import { entrarComo, semTransbordo, semViolacoes, TEMAS, usarTema } from './ajuda.ts';

async function irPara(page: Page, isMobile: boolean, ligacao: string) {
  if (isMobile) await page.getByRole('button', { name: 'Abrir menu' }).click();
  await page.getByRole('navigation').getByRole('link', { name: ligacao }).click();
}

async function trocarPara(page: Page, nome: string) {
  await page.context().clearCookies();
  await entrarComo(page, nome);
}

for (const tema of TEMAS) {
  test.describe(`tema ${tema}`, () => {
    test.beforeEach(async ({ page }) => usarTema(page, tema));

    test('certificações, CV, formação e propostas cumprem WCAG 2.1 AA', async ({ page, isMobile }) => {
      await entrarComo(page, 'Carla Exemplo');
      await page.goto('/#/desenvolvimento');
      await expect(page.getByRole('table', { name: 'As tuas certificações' })).toBeVisible();
      await expect(page.getByRole('table', { name: 'Interesses por área do catálogo' })).toBeVisible();
      await semViolacoes(page);
      await semTransbordo(page);

      await page.goto('/#/cv');
      await page.getByLabel('Ou cola o texto').fill('Trabalhei com Playwright, Postman e Kubernetes.');
      await page.getByRole('button', { name: 'Procurar competências' }).click();
      await expect(page.getByRole('table', { name: /encontradas no CV/ })).toBeVisible();
      await semViolacoes(page);
      await semTransbordo(page);

      await irPara(page, isMobile, 'Formação e mentoria');
      await expect(page.getByRole('heading', { name: 'Formação e mentoria', level: 1 })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Automação de Testes', level: 2 })).toBeVisible();
      await semViolacoes(page);
      await semTransbordo(page);

      await trocarPara(page, 'Teresa Exemplo');
      await irPara(page, isMobile, 'Propostas');
      await expect(page.getByRole('heading', { name: 'Propostas de competências', level: 1 })).toBeVisible();
      await expect(
        page.getByRole('heading', { name: 'Ferramenta Fictícia de Carga', level: 2 }),
      ).toBeVisible();
      await semViolacoes(page);
      await semTransbordo(page);
    });
  });
}

test('RF29: registar, alterar e apagar uma certificação; o alerta aparece', async ({ page }, info) => {
  const nome = `Certificação E2E ${info.project.name}`;
  await entrarComo(page, 'Joana Exemplo');
  await page.goto('/#/desenvolvimento');
  await page.getByRole('button', { name: 'Acrescentar certificação' }).click();
  await page.getByLabel('Designação').fill(nome);
  await page.getByLabel('Entidade').fill('Instituto Exemplo');
  await page.getByLabel('Ano de obtenção').fill('2025');
  const daqui30 = new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString().slice(0, 10);
  await page.getByLabel('Válida até').fill(daqui30);
  await page.getByRole('button', { name: 'Guardar certificação' }).click();

  const tabela = page.getByRole('table', { name: 'As tuas certificações' });
  const linha = tabela.getByRole('row').filter({ hasText: nome });
  await expect(linha.getByText('A expirar')).toBeVisible();
  await expect(page.locator('.callout-md.warn').filter({ hasText: nome })).toBeVisible();

  await page.getByRole('button', { name: `Editar ${nome}` }).click();
  await page.getByLabel('Não expira').check();
  await page.getByRole('button', { name: 'Guardar certificação' }).click();
  await expect(linha.getByText('Válida')).toBeVisible();
  await expect(linha.getByText('Não expira')).toBeVisible();

  page.once('dialog', (d) => void d.accept());
  await page.getByRole('button', { name: `Apagar ${nome}` }).click();
  await expect(tabela.getByRole('row').filter({ hasText: nome })).toHaveCount(0);
});

test('RF29: a chefia vê as certificações na ficha; quem tem uma a expirar é avisado no início', async ({
  page,
  isMobile,
}) => {
  await entrarComo(page, 'Carla Exemplo');
  await expect(page.getByText('Tens 1 certificação a expirar ou expirada.')).toBeVisible();

  await trocarPara(page, 'Paula Exemplo');
  await irPara(page, isMobile, 'Pesquisa');
  await page.getByRole('link', { name: 'Carla Exemplo', exact: true }).click();
  const certificacoes = page
    .locator('.callout')
    .filter({ has: page.getByRole('heading', { name: 'Certificações' }) });
  await expect(certificacoes.getByText('Certificação Fictícia de Cloud')).toBeVisible();
  await expect(certificacoes.getByText('A expirar')).toBeVisible();
});

test('RF30: oferecer-se para dar formação e aparecer na lista da área', async ({ page, isMobile }) => {
  await entrarComo(page, 'Marta Exemplo');
  await page.goto('/#/desenvolvimento');
  await page.getByRole('checkbox', { name: 'Posso dar formação ou mentoria em CI/CD e DevOps' }).check();
  await page.getByRole('button', { name: 'Guardar interesses' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Interesses guardados.' })).toBeVisible();

  await irPara(page, isMobile, 'Formação e mentoria');
  await page.getByLabel('Área').selectOption({ label: 'CI/CD e DevOps' });
  const seccao = page.getByRole('region', { name: 'CI/CD e DevOps' });
  await expect(seccao.getByText('Marta Exemplo')).toBeVisible();
  await expect(seccao.getByText('Hugo Exemplo')).toBeVisible();
  // Um colaborador sem papel vê o nome, mas não abre a ficha (D-02).
  await expect(seccao.getByRole('link')).toHaveCount(0);
});

test('RF25: propor uma ferramenta, o gestor aprova e a pessoa vê a decisão', async ({ page }, info) => {
  const ferramenta = `Ferramenta E2E ${info.project.name}`;
  await entrarComo(page, 'Pedro Exemplo');
  await page.goto('/#/desenvolvimento');
  await page.getByLabel('O que falta').fill(`${ferramenta}, Postman`);
  await page.getByRole('button', { name: 'Propor' }).click();
  await expect(page.getByText(`Propostas enviadas: «${ferramenta}».`)).toBeVisible();
  await expect(page.getByText('«Postman» já está no catálogo como Postman.')).toBeVisible();

  await trocarPara(page, 'Teresa Exemplo');
  await page.goto('/#/propostas');
  const painel = page
    .locator('form')
    .filter({ has: page.getByRole('heading', { name: ferramenta, level: 2 }) });
  await painel.getByLabel('Grupo').selectOption({ index: 1 });
  // "Área › Grupo": a área onde a competência nova vai aparecer.
  const areaEscolhida = (await painel.getByLabel('Grupo').locator('option:checked').textContent())!.split(
    ' › ',
  )[0]!;
  await painel.getByRole('button', { name: `Decidir sobre ${ferramenta}` }).click();
  await expect(
    page.getByRole('status').filter({ hasText: `«${ferramenta}» entrou no catálogo.` }),
  ).toBeVisible();
  await expect(page.getByRole('heading', { name: ferramenta, level: 2 })).toHaveCount(0);

  await trocarPara(page, 'Pedro Exemplo');
  await page.goto('/#/desenvolvimento');
  const linha = page
    .getByRole('table', { name: 'As tuas propostas de competências' })
    .getByRole('row')
    .filter({ hasText: ferramenta });
  await expect(linha.getByText('Aprovada')).toBeVisible();
  await linha.getByRole('link', { name: 'indicar o nível' }).click();
  await expect(page).toHaveURL(/#\/perfil\/[0-9a-f-]{36}$/);
  await expect(page.getByRole('heading', { name: areaEscolhida, level: 2, exact: true })).toBeVisible();
});

test('RF31: o CV sugere competências sem nível; o nível indica-se no questionário', async ({ page }) => {
  await entrarComo(page, 'Ana Exemplo');
  await page.goto('/#/cv');
  await page.getByLabel('Ficheiro (.docx ou .txt)').setInputFiles({
    name: 'cv-ficticio.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('Projetos com Kubernetes e Selenium. Inglês fluente.'),
  });
  await expect(page.getByText('Lido: cv-ficticio.txt.')).toBeVisible();
  await page.getByRole('button', { name: 'Procurar competências' }).click();
  const tabela = page.getByRole('table', { name: /encontradas no CV/ });
  for (const c of ['Kubernetes', 'Selenium', 'Inglês'])
    await expect(tabela.locator('tbody tr').filter({ hasText: c }).first()).toBeVisible();
  // Nunca um nível sugerido.
  await expect(tabela).not.toContainText(/nível [0-4]|B2|C1/);
  await tabela.getByRole('link', { name: /Kubernetes$/ }).click();
  await expect(page).toHaveURL(/#\/perfil\/[0-9a-f-]{36}$/);
});
