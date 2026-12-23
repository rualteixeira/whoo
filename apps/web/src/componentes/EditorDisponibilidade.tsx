import {
  ErroApi,
  NOMES_DISPONIBILIDADE,
  type Disponibilidade,
  type EstadoDisponibilidade,
} from '@whoo/contracts';
import { useId, useState, type FormEvent } from 'react';
import { api } from '../api.ts';
import { dataCurta, textoDisponibilidade } from '../formato.ts';

interface Props {
  pessoaId: string;
  atual: Disponibilidade | null;
  /** "A tua disponibilidade" ou "Disponibilidade". */
  titulo: string;
  aoGuardar(): void;
  avisar(msg: string): void;
}

const ESTADOS: EstadoDisponibilidade[] = ['disponivel', 'em_projeto', 'indisponivel'];

/** D-03: a própria pessoa ou o gestor de recursos declaram a disponibilidade. */
export function EditorDisponibilidade({ pessoaId, atual, titulo, aoGuardar, avisar }: Props) {
  const id = useId();
  const [estado, setEstado] = useState<EstadoDisponibilidade | ''>(atual?.estado ?? '');
  const [data, setData] = useState(atual?.data ?? '');
  const [nota, setNota] = useState(atual?.nota ?? '');
  const [aGuardar, setAGuardar] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function guardar(e: FormEvent) {
    e.preventDefault();
    if (!estado) {
      setErro('Escolhe um estado.');
      return;
    }
    setAGuardar(true);
    setErro(null);
    try {
      await api.guardarDisponibilidade(pessoaId, {
        estado,
        data: estado === 'indisponivel' || !data ? null : data,
        nota: nota.trim() || null,
      });
      avisar('Disponibilidade guardada.');
      aoGuardar();
    } catch (x) {
      setErro(x instanceof ErroApi ? x.message : 'Não foi possível guardar.');
    } finally {
      setAGuardar(false);
    }
  }

  return (
    <form className="callout" onSubmit={(e) => void guardar(e)} aria-labelledby={`${id}-t`} noValidate>
      <h2 id={`${id}-t`}>{titulo}</h2>
      <p>
        {textoDisponibilidade(atual)}
        {atual &&
          ` · alterada a ${dataCurta(atual.atualizadaEm)}${atual.atualizadaPeloProprio ? '' : ' pelo gestor de recursos'}`}
      </p>
      <fieldset className="picks">
        <legend>Estado</legend>
        {ESTADOS.map((s) => (
          <label key={s} className="pick pick-small">
            <input type="radio" name={`${id}-estado`} checked={estado === s} onChange={() => setEstado(s)} />
            {NOMES_DISPONIBILIDADE[s]}
          </label>
        ))}
      </fieldset>
      {estado && estado !== 'indisponivel' && (
        <label className="filter">
          {estado === 'disponivel' ? 'A partir de (vazio: já)' : 'Até (vazio: sem data de fim)'}
          <input type="date" value={data} onChange={(e) => setData(e.target.value)} />
        </label>
      )}
      <label className="filter">
        Nota (opcional)
        <textarea value={nota} maxLength={300} rows={2} onChange={(e) => setNota(e.target.value)} />
      </label>
      {erro && (
        <p className="error" role="alert">
          {erro}
        </p>
      )}
      <button type="submit" className="btn btn-primary" disabled={aGuardar}>
        Guardar disponibilidade
      </button>
    </form>
  );
}
