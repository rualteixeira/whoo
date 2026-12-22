import { ErroApi, type Catalogo, type Perfil } from '@whoo/contracts';
import { useEffect, useId, useState, type FormEvent } from 'react';
import { api } from '../../api.ts';
import { dataCurta } from '../../formato.ts';

/** Campo de anos: vazio é "sem resposta", nunca 0 (regra 4). */
const lerAnos = (texto: string): number | null => (texto.trim() === '' ? null : Number(texto));
const textoAnos = (n: number | null | undefined) => (n === null || n === undefined ? '' : String(n));

interface Props {
  catalogo: Catalogo;
  avisar(msg: string): void;
}

/** RF01: caracterização profissional (o antigo F01). */
export function Caracterizacao({ catalogo, avisar }: Props) {
  const id = useId();
  const [perfil, setPerfil] = useState<Perfil | null>(null);
  const [funcaoAtual, setFuncaoAtual] = useState('');
  const [anosTi, setAnosTi] = useState('');
  const [anosEsp, setAnosEsp] = useState<Record<string, string>>({});
  const [anteriores, setAnteriores] = useState<Set<string>>(new Set());
  const [aGuardar, setAGuardar] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  function preencher(p: Perfil) {
    setPerfil(p);
    setFuncaoAtual(p.funcaoAtualId ?? '');
    setAnosTi(textoAnos(p.anosTi));
    setAnosEsp(Object.fromEntries(p.especialidades.map((e) => [e.especialidadeId, String(e.anos)])));
    setAnteriores(new Set(p.funcoesAnterioresIds));
  }

  useEffect(() => {
    api
      .perfil()
      .then(preencher)
      .catch(() => setErro('Não foi possível carregar a caracterização.'));
  }, []);

  const anosValidos = (t: string) => t.trim() === '' || (/^\d{1,2}$/.test(t.trim()) && Number(t) <= 60);
  const invalido = !anosValidos(anosTi) || Object.values(anosEsp).some((t) => !anosValidos(t));

  async function guardar(e: FormEvent) {
    e.preventDefault();
    if (invalido) {
      setErro('Os anos têm de ser um número inteiro de 0 a 60, ou ficar em branco.');
      return;
    }
    setAGuardar(true);
    setErro(null);
    try {
      const especialidades = Object.entries(anosEsp)
        .map(([especialidadeId, t]) => ({ especialidadeId, anos: lerAnos(t) }))
        .filter((x): x is { especialidadeId: string; anos: number } => x.anos !== null);
      preencher(
        await api.guardarPerfil({
          funcaoAtualId: funcaoAtual || null,
          anosTi: lerAnos(anosTi),
          especialidades,
          funcoesAnterioresIds: [...anteriores],
        }),
      );
      avisar('Caracterização guardada.');
    } catch (x) {
      setErro(x instanceof ErroApi ? x.message : 'Não foi possível guardar.');
    } finally {
      setAGuardar(false);
    }
  }

  if (!perfil)
    return erro ? (
      <p className="error" role="alert">
        {erro}
      </p>
    ) : (
      <p className="sub">A carregar…</p>
    );

  return (
    <form className="panel" onSubmit={(e) => void guardar(e)} aria-labelledby={`${id}-titulo`} noValidate>
      <h2 id={`${id}-titulo`}>Caracterização profissional</h2>
      <p className="sub">
        {perfil.atualizadoEm
          ? `Última alteração a ${dataCurta(perfil.atualizadoEm)}.`
          : 'Ainda não preencheste. O que deixares em branco fica sem resposta.'}
      </p>
      <div className="form-row">
        <label className="filter">
          Função atual
          <select value={funcaoAtual} onChange={(e) => setFuncaoAtual(e.target.value)}>
            <option value="">Sem resposta</option>
            {catalogo.funcoes
              .filter((f) => f.podeSerAtual)
              .map((f) => (
                <option key={f.id} value={f.id}>
                  {f.nome}
                </option>
              ))}
          </select>
        </label>
        <label className="filter">
          Anos em TI
          <input
            type="text"
            inputMode="numeric"
            value={anosTi}
            aria-invalid={!anosValidos(anosTi)}
            onChange={(e) => setAnosTi(e.target.value)}
          />
        </label>
      </div>
      <fieldset className="picks">
        <legend>Anos em cada especialidade da QMDA</legend>
        <div className="form-row" style={{ width: '100%' }}>
          {catalogo.especialidades.map((e) => (
            <label key={e.id} className="filter">
              {e.nome}
              <input
                type="text"
                inputMode="numeric"
                value={anosEsp[e.id] ?? ''}
                aria-invalid={!anosValidos(anosEsp[e.id] ?? '')}
                onChange={(ev) => setAnosEsp({ ...anosEsp, [e.id]: ev.target.value })}
              />
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className="picks">
        <legend>Outras funções que já desempenhaste</legend>
        {catalogo.funcoes.map((f) => (
          <label key={f.id} className="pick pick-small">
            <input
              type="checkbox"
              checked={anteriores.has(f.id)}
              onChange={(e) => {
                const s = new Set(anteriores);
                if (e.target.checked) s.add(f.id);
                else s.delete(f.id);
                setAnteriores(s);
              }}
            />
            {f.nome}
          </label>
        ))}
      </fieldset>
      {erro && (
        <p className="error" role="alert">
          {erro}
        </p>
      )}
      <div>
        <button type="submit" className="btn btn-primary" disabled={aGuardar}>
          Guardar caracterização
        </button>
      </div>
    </form>
  );
}
