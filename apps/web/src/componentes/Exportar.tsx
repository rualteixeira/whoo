import type { FormatoExportacao } from '@whoo/contracts';
import { useState } from 'react';
import { baixar } from '../exportar.ts';
import { mensagemDeErro } from '../api.ts';

interface Props {
  /** O caminho da exportação para cada formato (ver `caminhosExportacao`). */
  caminho(formato: FormatoExportacao): string;
  /** Só a pesquisa: o mesmo pedido que está no ecrã. */
  corpo?: unknown;
  /** O que se exporta, para os leitores de ecrã ("Exportar pesquisa"). */
  rotulo: string;
}

/** RF22: exportar o que está no ecrã para CSV ou Excel, com as permissões do ecrã. */
export function Exportar({ caminho, corpo, rotulo }: Props) {
  const [aExportar, setAExportar] = useState<FormatoExportacao | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  async function exportar(formato: FormatoExportacao) {
    setAExportar(formato);
    setErro(null);
    try {
      await baixar(caminho(formato), corpo);
    } catch (e) {
      setErro(mensagemDeErro(e, 'Não foi possível exportar.'));
    } finally {
      setAExportar(null);
    }
  }

  return (
    <div className="exportar">
      <div className="exportar-botoes" role="group" aria-label={rotulo}>
        <button
          type="button"
          className="btn btn-small"
          disabled={aExportar !== null}
          onClick={() => void exportar('csv')}
        >
          {aExportar === 'csv' ? 'A exportar…' : 'Exportar CSV'}
        </button>
        <button
          type="button"
          className="btn btn-small"
          disabled={aExportar !== null}
          onClick={() => void exportar('xlsx')}
        >
          {aExportar === 'xlsx' ? 'A exportar…' : 'Exportar Excel'}
        </button>
      </div>
      {erro && (
        <p className="error" role="alert">
          {erro}
        </p>
      )}
    </div>
  );
}
