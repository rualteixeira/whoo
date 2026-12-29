import { ErroApi, type SugestoesCv as Sugestoes } from '@whoo/contracts';
import { useId, useState, type ChangeEvent, type FormEvent } from 'react';
import { api } from '../../api.ts';
import { textoDeDocx } from '../../docx.ts';

const MAX_TEXTO = 200_000;

/**
 * RF31: procura no CV as competências do catálogo. O ficheiro é lido no browser e só o texto
 * vai para a API, que não o guarda. Nunca se sugere um nível: indicas tu no questionário.
 */
export function SugestoesCv() {
  const id = useId();
  const [texto, setTexto] = useState('');
  const [nomeFicheiro, setNomeFicheiro] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [aProcurar, setAProcurar] = useState(false);
  const [resultado, setResultado] = useState<Sugestoes | null>(null);

  async function lerFicheiro(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    setErro(null);
    if (!f) return;
    try {
      const nome = f.name.toLowerCase();
      if (nome.endsWith('.docx')) setTexto(await textoDeDocx(f));
      else if (nome.endsWith('.txt')) setTexto(await f.text());
      else throw new Error('Só ficheiros .docx ou .txt. De um PDF, copia o texto e cola-o abaixo.');
      setNomeFicheiro(f.name);
    } catch (er) {
      setErro(er instanceof Error ? er.message : 'Não foi possível ler o ficheiro.');
    }
  }

  async function procurar(e: FormEvent) {
    e.preventDefault();
    setErro(null);
    if (!texto.trim()) return setErro('Escolhe um ficheiro ou cola o texto do CV.');
    if (texto.length > MAX_TEXTO) return setErro('O texto é demasiado comprido.');
    setAProcurar(true);
    try {
      setResultado(await api.sugestoesCv(texto));
    } catch (er) {
      setErro(er instanceof ErroApi ? er.message : 'Não foi possível procurar.');
    } finally {
      setAProcurar(false);
    }
  }

  const porResponder = resultado?.sugestoes.filter((s) => !s.respondida) ?? [];

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Sugestões a partir do CV</h1>
          <p>
            Procura no teu CV as competências do catálogo. O CV mostra o que conheces, mas não o nível: esse
            indicas tu, no questionário.
          </p>
        </div>
      </div>
      <div className="callout-md note">
        <p>
          O ficheiro é lido no teu browser e não é guardado. Só o texto é usado para esta procura e depois
          esquecido.
        </p>
      </div>
      <form className="panel" onSubmit={(e) => void procurar(e)} aria-labelledby={`${id}-titulo`} noValidate>
        <h2 id={`${id}-titulo`}>O teu CV</h2>
        <label className="filter">
          Ficheiro (.docx ou .txt)
          <input type="file" accept=".docx,.txt" onChange={(e) => void lerFicheiro(e)} />
        </label>
        {nomeFicheiro && <p className="sub">Lido: {nomeFicheiro}.</p>}
        <label className="filter" style={{ width: '100%' }}>
          Ou cola o texto
          <textarea rows={8} value={texto} onChange={(e) => setTexto(e.target.value)} />
        </label>
        {erro && (
          <p className="error" role="alert">
            {erro}
          </p>
        )}
        <div className="cell-actions">
          <button type="submit" className="btn btn-primary" disabled={aProcurar}>
            Procurar competências
          </button>
        </div>
      </form>

      {resultado && (
        <section className="stack stack-sm" aria-labelledby={`${id}-resultado`}>
          <h2 className="section-title" id={`${id}-resultado`}>
            Competências encontradas
          </h2>
          <p className="sub" role="status">
            {resultado.sugestoes.length === 0
              ? 'Não encontrámos nomes do catálogo neste texto.'
              : `${resultado.sugestoes.length} encontradas, ${porResponder.length} ainda sem resposta no teu perfil.`}
          </p>
          {resultado.sugestoes.length > 0 && (
            <div
              className="table-wrap"
              role="region"
              aria-label="Competências encontradas (desliza para o lado)"
              // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
              tabIndex={0}
            >
              <table className="table tabela-cartoes">
                <caption className="sr-only">Competências do catálogo encontradas no CV</caption>
                <thead>
                  <tr>
                    <th scope="col">Competência</th>
                    <th scope="col">No teu perfil</th>
                    <th scope="col">
                      <span className="sr-only">Ações</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {resultado.sugestoes.map((s) => (
                    <tr key={s.competenciaId}>
                      <td>
                        {s.nome}
                        <div className="sub">{s.area}</div>
                      </td>
                      <td data-rotulo="No teu perfil">
                        {s.respondida ? 'Já respondida' : <span className="tag tag-sky">Sem resposta</span>}
                      </td>
                      <td>
                        <a
                          className="btn btn-small"
                          href={`#/perfil/${s.areaCompetenciaId}`}
                          aria-label={`${s.respondida ? 'Rever' : 'Indicar o nível de'} ${s.nome}`}
                        >
                          {s.respondida ? 'Rever' : 'Indicar o nível'}
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="sub">
            Falta alguma coisa que está no CV? Propõe-a em{' '}
            <a href="#/desenvolvimento">Certificações e interesses</a>.
          </p>
        </section>
      )}
    </div>
  );
}
