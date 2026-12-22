// Organização FICTÍCIA para desenvolvimento e testes. Nenhum destes dados é real.
// Os IDs Entra são UUID inventados; os nomes seguem o padrão "<Nome> Exemplo" do protótipo.
import type { Papel } from '@whoo/contracts';
import type { PessoaDiretorio } from './diretorio.ts';

export const oidFicticio = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

export const AREA_FICTICIA = {
  id: '5f0c9e7a-7a43-4d4f-9a33-0d2f5b8e6a10',
  codigo: 'QMDA',
  nome: 'Quality Management & Delivery Assurance',
};

/** Responsável fictício da área: pertence à área quem está abaixo desta pessoa. */
export const RESPONSAVEL_FICTICIO = oidFicticio(1);

interface PessoaFicticia extends PessoaDiretorio {
  descricao: string;
  papeis: Papel[];
}

const p = (
  n: number,
  nome: string,
  cargo: string,
  chefia: number | null,
  papeis: Papel[] = [],
  ativo = true,
): PessoaFicticia => {
  const papeisTexto = papeis.length ? ` · ${papeis.join(', ')}` : '';
  return {
    entraOid: oidFicticio(n),
    nome,
    email: `${nome
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\s+/g, '.')}@exemplo.invalid`,
    cargo,
    chefiaEntraOid: chefia === null ? null : oidFicticio(chefia),
    ativo,
    descricao: `${cargo}${papeisTexto}`,
    papeis,
  };
};

export const ORGANIZACAO_FICTICIA: readonly PessoaFicticia[] = [
  // Fora da área: a direção acima do responsável e outra área ao lado.
  p(90, 'Direção Exemplo', 'Diretor', null),
  p(91, 'Outra Área Exemplo', 'Manager', 90),
  p(92, 'Fora Exemplo', 'Quality Engineer', 91),

  // Área fictícia: responsável, managers, team leads e equipas.
  p(1, 'Teresa Exemplo', 'Senior Manager', 90, ['gestor_competencias']),
  p(2, 'Jorge Exemplo', 'Manager', 1, ['requisitante']),
  p(3, 'Luísa Exemplo', 'Manager', 1, ['gestor_recursos']),
  p(30, 'Catarina Exemplo', 'Comercial', 1, ['requisitante']),
  p(4, 'Paula Exemplo', 'Test Lead', 2),
  p(5, 'Nuno Exemplo', 'Test Lead', 2),
  p(6, 'Helena Exemplo', 'Test Lead', 3),
  p(7, 'Bruno Exemplo', 'Tech Lead', 3),
  p(8, 'Ana Exemplo', 'Quality Engineer', 4),
  p(9, 'Sofia Exemplo', 'Quality Engineer', 4),
  p(10, 'Carla Exemplo', 'Quality Engineer', 4),
  p(11, 'Pedro Exemplo', 'QA/BQA', 4),
  p(12, 'Joana Exemplo', 'QA/BQA', 4),
  p(13, 'Rui Exemplo', 'Automation Developer', 5),
  p(14, 'Marta Exemplo', 'RPA Developer', 5),
  p(15, 'Tiago Exemplo', 'Automation Developer', 5),
  p(16, 'Miguel Exemplo', 'Automation Developer', 5),
  p(17, 'Rita Exemplo', 'RPA Developer', 5),
  p(18, 'Inês Exemplo', 'Quality Engineer', 6),
  p(19, 'André Exemplo', 'Quality Engineer', 6),
  p(20, 'Beatriz Exemplo', 'QA/BQA', 6),
  p(21, 'Hugo Exemplo', 'Automation Developer', 6),
  p(22, 'Cláudia Exemplo', 'Quality Engineer', 6),
  p(23, 'Diogo Exemplo', 'DevOps Engineer', 7),
  p(24, 'Filipe Exemplo', 'DevOps Engineer', 7),
  p(25, 'Mariana Exemplo', 'DevOps Engineer', 7),
  p(26, 'Ricardo Exemplo', 'Automation Developer', 7),
  p(27, 'Sara Exemplo', 'Quality Engineer', 7),
  p(28, 'Vasco Exemplo', 'RPA Developer', 7),
  p(29, 'Leonor Exemplo', 'Quality Engineer', 2),
  // Conta desativada no diretório: fica inativa no Whoo (D-14).
  p(31, 'Inativo Exemplo', 'Quality Engineer', 4, [], false),
];
