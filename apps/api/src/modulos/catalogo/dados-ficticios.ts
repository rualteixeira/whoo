// Catálogo PEQUENO de desenvolvimento e testes. Segue a estrutura dos formulários
// (formulário, área, grupo, competência), mas não é o catálogo real: esse chega na carga
// inicial (fase 8). Algumas competências repetem-se de propósito em várias áreas (RF26).
import { count } from 'drizzle-orm';
import type pg from 'pg';
import { emTransacao } from '../../bd/contexto.ts';
import { escala } from '../../bd/esquema.ts';
import { SISTEMA } from '../auditoria/servico.ts';
import { importarCatalogo, type DefinicaoCatalogo } from './servico.ts';

const pratica = (nome: string) => ({ nome, tipo: 'pratica' });
const ferramenta = (nome: string) => ({ nome, tipo: 'ferramenta' });
const idioma = (nome: string) => ({ nome, tipo: 'idioma' });

export const CATALOGO_FICTICIO: DefinicaoCatalogo = {
  escalas: [
    {
      codigo: 'nivel_0_4',
      nome: 'Nível de 0 a 4',
      tipo: 'nivel',
      // Só o 0 tem definição no documento de requisitos; as outras estão por aprovar (D-17).
      valores: [
        { valor: '0', nome: '0', descricao: 'Sem conhecimentos' },
        { valor: '1', nome: '1' },
        { valor: '2', nome: '2' },
        { valor: '3', nome: '3' },
        { valor: '4', nome: '4' },
      ],
    },
    {
      codigo: 'cefr',
      nome: 'Quadro Europeu Comum de Referência para as Línguas',
      tipo: 'cefr',
      valores: [
        { valor: 'A1', nome: 'Iniciação' },
        { valor: 'A2', nome: 'Elementar' },
        { valor: 'B1', nome: 'Limiar' },
        { valor: 'B2', nome: 'Vantagem' },
        { valor: 'C1', nome: 'Autonomia' },
        { valor: 'C2', nome: 'Mestria' },
      ],
    },
  ],
  // D-06: a junção das duas listas do documento.
  tipos: [
    { codigo: 'pratica', nome: 'Atividade ou prática' },
    { codigo: 'conhecimento', nome: 'Conhecimento' },
    { codigo: 'ferramenta', nome: 'Ferramenta ou tecnologia' },
    { codigo: 'norma', nome: 'Norma' },
    { codigo: 'setor', nome: 'Setor ou domínio de negócio' },
    { codigo: 'idioma', nome: 'Idioma' },
    { codigo: 'interna', nome: 'Ferramenta interna' },
  ],
  funcoes: [
    { nome: 'Quality Engineer', podeSerAtual: true },
    { nome: 'QA/BQA', podeSerAtual: true },
    { nome: 'Automation Developer', podeSerAtual: true },
    { nome: 'DevOps Engineer', podeSerAtual: true },
    { nome: 'RPA Developer', podeSerAtual: true },
    { nome: 'Test Lead', podeSerAtual: true },
    { nome: 'Programador', podeSerAtual: false },
    { nome: 'Analista funcional', podeSerAtual: false },
    { nome: 'Gestor de projeto', podeSerAtual: false },
  ],
  especialidades: ['Qualidade e testes', 'DevOps e plataformas', 'Automação e RPA'],
  areas: [
    {
      codigo: '02',
      nome: 'Tipos e Técnicas de Teste',
      formulario: 'F01',
      temFiltro: true,
      escala: 'nivel_0_4',
      grupos: [
        {
          nome: 'Técnicas de teste',
          competencias: [
            pratica('Testes exploratórios'),
            pratica('Testes de regressão'),
            pratica('Testes de contrato'),
          ],
        },
      ],
    },
    {
      codigo: '03',
      nome: 'Automação de Testes',
      formulario: 'F01',
      temFiltro: true,
      escala: 'nivel_0_4',
      grupos: [
        {
          nome: 'Ferramentas de automação web',
          competencias: [ferramenta('Playwright'), ferramenta('Selenium'), ferramenta('Cypress')],
        },
        {
          nome: 'Práticas de automação',
          competencias: [
            pratica('Page Object Model'),
            pratica('Testes de contrato'),
            pratica('IA aplicada a testes'),
          ],
        },
      ],
    },
    {
      codigo: '10',
      nome: 'API e Integração',
      formulario: 'F02',
      temFiltro: true,
      escala: 'nivel_0_4',
      grupos: [
        { nome: 'Ferramentas de API', competencias: [ferramenta('Postman'), ferramenta('REST Assured')] },
        {
          nome: 'Práticas de API',
          competencias: [pratica('Testes de API REST'), pratica('Testes de contrato')],
        },
      ],
    },
    {
      codigo: '14',
      nome: 'CI/CD e DevOps',
      formulario: 'F03',
      temFiltro: true,
      escala: 'nivel_0_4',
      grupos: [
        {
          nome: 'Integração e entrega contínuas',
          competencias: [
            pratica('Pipelines de CI/CD'),
            pratica('Infraestrutura como código'),
            pratica('Quality gates'),
          ],
        },
      ],
    },
    {
      codigo: '15',
      nome: 'Cloud e Infraestrutura',
      formulario: 'F03',
      temFiltro: true,
      escala: 'nivel_0_4',
      grupos: [
        {
          nome: 'Plataformas',
          competencias: [
            ferramenta('Kubernetes'),
            ferramenta('Azure'),
            pratica('Infraestrutura como código'),
          ],
        },
      ],
    },
    {
      codigo: '20',
      nome: 'Inteligência Artificial e Machine Learning',
      formulario: 'F04',
      temFiltro: true,
      escala: 'nivel_0_4',
      grupos: [
        {
          nome: 'IA no ciclo de testes',
          competencias: [pratica('IA aplicada a testes'), pratica('Engenharia de prompts')],
        },
      ],
    },
    {
      codigo: '27',
      nome: 'Idiomas',
      formulario: 'F05',
      // D-27: sem filtro, porque a escala CEFR não tem 0.
      temFiltro: false,
      escala: 'cefr',
      grupos: [
        {
          nome: 'Idiomas de trabalho',
          competencias: [idioma('Inglês'), idioma('Francês'), idioma('Espanhol'), idioma('Alemão')],
        },
      ],
    },
  ],
};

/** Carrega o catálogo fictício se a área ainda não tiver catálogo. */
export async function carregarCatalogoFicticio(pool: pg.Pool, areaId: string): Promise<boolean> {
  return emTransacao(pool, { areaId }, async (tx) => {
    const [{ n } = { n: 0 }] = await tx.bd.select({ n: count() }).from(escala);
    if (n > 0) return false;
    await importarCatalogo(tx, areaId, CATALOGO_FICTICIO, SISTEMA);
    return true;
  });
}
