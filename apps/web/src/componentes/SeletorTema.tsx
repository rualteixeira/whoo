import { useState } from 'react';
import { aplicarTema, lerTema, type Tema } from '../tema.ts';

const OPCOES: { valor: Tema; rotulo: string }[] = [
  { valor: 'claro', rotulo: 'Claro' },
  { valor: 'escuro', rotulo: 'Escuro' },
  { valor: 'sistema', rotulo: 'Sistema' },
];

export function SeletorTema({ className = '' }: { className?: string }) {
  const [tema, setTema] = useState<Tema>(lerTema);
  return (
    <div className={`theme-toggle ${className}`} role="group" aria-label="Tema">
      {OPCOES.map((o) => (
        <button
          key={o.valor}
          type="button"
          aria-pressed={tema === o.valor}
          onClick={() => {
            aplicarTema(o.valor);
            setTema(o.valor);
          }}
        >
          {o.rotulo}
        </button>
      ))}
    </div>
  );
}
