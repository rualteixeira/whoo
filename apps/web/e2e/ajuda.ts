import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

export const TEMAS = ['claro', 'escuro'] as const;

/** Fixa o tema antes de a página carregar (o mesmo que o seletor guarda). */
export async function usarTema(page: Page, tema: (typeof TEMAS)[number]) {
  await page.addInitScript((t) => localStorage.setItem('whoo-tema', t), tema);
}

/** WCAG 2.1 AA com axe. Falha com a lista das violações. */
export async function semViolacoes(page: Page) {
  // As cores mudam com transições curtas: medir o contraste a meio daria falsos negativos.
  await page.evaluate(() => Promise.all(document.getAnimations().map((x) => x.finished)));
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  const resumo = r.violations.map(
    (v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`,
  );
  expect(resumo).toEqual([]);
}

export async function entrarComo(page: Page, nome: string) {
  await page.goto('/');
  const valor = await page.locator('option', { hasText: nome }).first().getAttribute('value');
  await page.getByLabel('Entrar como').selectOption(valor!);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText(`Olá, ${nome.split(' ')[0]}`);
}
