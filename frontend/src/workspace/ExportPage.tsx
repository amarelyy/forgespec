import { useState } from 'react';
import { errorText, useSession } from './context';
import { useProject } from './projects';

/** Download the parts list as a spreadsheet (CSV) or as a clean PDF with the team and every spec, without prices. */
export function ExportPage() {
  const project = useProject()!;
  const { api } = useSession();
  const [busy, setBusy] = useState<'csv' | 'pdf' | ''>('');
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [removed, setRemoved] = useState(false);
  const [deprecated, setDeprecated] = useState(false);

  const run = async (format: 'csv' | 'pdf') => {
    setBusy(format);
    setError('');
    setDone('');
    try {
      const info = await api.exports.generate(project.id, { format, include_deprecated: deprecated, include_removed: removed });
      const file = await api.exports.download(info);
      const url = URL.createObjectURL(file.blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = file.filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setDone(`${file.filename} downloaded (${info.item_count} ${info.item_count === 1 ? 'line' : 'lines'}).`);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy('');
    }
  };

  return (
    <section className="ws-page">
      <h1>Export</h1>
      <p className="ws-muted">Download the parts list of {project.name}.</p>
      <div className="ex-cards">
        <div className="ex-card">
          <strong>PDF</strong>
          <span className="ws-muted">A tidy document: project name, owner and contributors, then every part with its specifications. No prices.</span>
          <button type="button" className="btn btn-primary ws-sm" disabled={!!busy} onClick={() => run('pdf')}>
            {busy === 'pdf' ? 'Preparing...' : 'Download PDF'}
          </button>
        </div>
        <div className="ex-card">
          <strong>CSV</strong>
          <span className="ws-muted">A spreadsheet for suppliers, with quantities, prices and specs.</span>
          <button type="button" className="btn ws-sm" disabled={!!busy} onClick={() => run('csv')}>
            {busy === 'csv' ? 'Preparing...' : 'Download CSV'}
          </button>
        </div>
      </div>
      <fieldset className="ex-opts">
        <legend>Include</legend>
        <label>
          <input type="checkbox" checked={deprecated} onChange={(e) => setDeprecated(e.target.checked)} /> Deprecated parts
        </label>
        <label>
          <input type="checkbox" checked={removed} onChange={(e) => setRemoved(e.target.checked)} /> Removed parts
        </label>
      </fieldset>
      {error && <p className="ws-error" role="alert">{error}</p>}
      {done && <p className="ws-muted" role="status">{done}</p>}
    </section>
  );
}
