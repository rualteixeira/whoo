// Aplica o tema guardado (ou o do sistema) antes de a página pintar. Ver src/tema.ts.
(function () {
  try {
    var escolha = localStorage.getItem('whoo-tema');
    var escuro = escolha === 'escuro' || (escolha !== 'claro' && matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.setAttribute('data-theme', escuro ? 'dark' : 'light');
  } catch (e) {
    document.documentElement.setAttribute('data-theme', 'light');
  }
})();
