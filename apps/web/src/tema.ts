/** Escolha do utilizador. "sistema" segue a preferência do sistema operativo. */
export type Tema = 'claro' | 'escuro' | 'sistema';

const CHAVE = 'whoo-tema';

export function lerTema(): Tema {
  try {
    const v = localStorage.getItem(CHAVE);
    return v === 'claro' || v === 'escuro' ? v : 'sistema';
  } catch {
    return 'sistema';
  }
}

export function resolverTema(tema: Tema, sistemaEscuro: boolean): 'light' | 'dark' {
  if (tema === 'sistema') return sistemaEscuro ? 'dark' : 'light';
  return tema === 'escuro' ? 'dark' : 'light';
}

/** Guarda a escolha e aplica-a já em <html data-theme>, como faz public/tema-init.js no arranque. */
export function aplicarTema(tema: Tema): void {
  try {
    if (tema === 'sistema') localStorage.removeItem(CHAVE);
    else localStorage.setItem(CHAVE, tema);
  } catch {
    // Sem localStorage (modo privado): aplica só nesta página.
  }
  const sistemaEscuro = window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
  document.documentElement.setAttribute('data-theme', resolverTema(tema, sistemaEscuro));
}
