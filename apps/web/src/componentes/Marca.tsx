/** Logótipo Whoo, com a versão clara para o tema escuro (o SVG original tem a cor fixa). */
export function LogotipoWhoo({ altura = 40 }: { altura?: number }) {
  return (
    <span className="brand">
      <img
        className="so-tema-claro"
        src="/marca/whoo.svg"
        alt="Whoo"
        style={{ height: altura, width: 'auto', display: 'block' }}
      />
      <img
        className="so-tema-escuro"
        src="/marca/whoo-escuro.svg"
        alt="Whoo"
        style={{ height: altura, width: 'auto', display: 'block' }}
      />
    </span>
  );
}

export function MarcaNoesis() {
  return (
    <div className="marca-noesis">
      <span>by</span>
      <span role="img" aria-label="Noesis" className="marca-noesis-logo" />
    </div>
  );
}
