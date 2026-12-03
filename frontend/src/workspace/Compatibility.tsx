import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import type { Project } from '../index';
import type { CompatibilityReport, ReportEntry } from '../index';
import { errorText, useSession } from './context';
import { useProject, useProjects } from './projects';
import { Rules } from './Rules';

/**
 * Rules and checks are one page, reachable as /rules and as /projects/<name>/compatibility.
 * In a project it shows the failed checks and every rule with what it found; outside one it lists the rules.
 */
export function Compatibility() {
  const project = useProject();
  return project ? <ProjectChecks project={project} /> : <AllRules />;
}

/** /rules with no project open: the rule list, and a way to see how a project does against it. */
function AllRules() {
  const { projects, path } = useProjects();
  const navigate = useNavigate();
  return (
    <>
      {projects.length > 0 && (
        <div className="rl-pick">
          <label>
            See how a project does against these rules
            <select value="" onChange={(e) => e.target.value && navigate(`${path(e.target.value)}/rules`)}>
              <option value="">Choose a project...</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      <Rules />
    </>
  );
}

/** Every failed check, errors first and then warnings. A part in an alert opens on the board. */
function ProjectChecks({ project }: { project: Project }) {
  const { api } = useSession();
  const { path } = useProjects();
  const [report, setReport] = useState<CompatibilityReport | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const reload = () => api.rules.report(project.id).then(setReport, (e) => setError(errorText(e)));
  useEffect(() => {
    void reload();
  }, [api, project.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const recheck = async () => {
    setBusy(true);
    setError('');
    try {
      setReport((await api.rules.evaluate(project.id)).report);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const group = (title: string, kind: 'err' | 'warn', entries: ReportEntry[]) => (
    <section className="cp-group" aria-label={title}>
      <header>
        <h2>{title}</h2>
        <span className={`pill ${entries.length ? `p-${kind}` : 'p-ok'}`}>{entries.length}</span>
      </header>
      {entries.length === 0 && <p className="ws-muted">None.</p>}
      <ul className="cp-list">
        {entries.map((e, i) => (
          <li key={`${e.rule_id}-${i}`} className={`cp-item is-${kind}`}>
            <strong>{e.rule_name}</strong>
            <span>{e.message}</span>
            <span className="cp-parts">
              {e.items.map((it) => (
                <Link key={it.id} className="cp-part" to={`${path(project)}/bom?part=${encodeURIComponent(it.id)}`}>
                  {it.designator || it.mpn}
                  {it.designator && <small> {it.mpn}</small>}
                </Link>
              ))}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );

  return (
    <section className="ws-page">
      <div className="ws-pagehead">
        <h1>Rules and checks</h1>
        {project.role !== 'viewer' && (
          <button type="button" className="btn ws-sm" onClick={recheck} disabled={busy}>
            {busy ? 'Checking...' : 'Check again'}
          </button>
        )}
      </div>
      {error && <p className="ws-error" role="alert">{error}</p>}
      {!report && !error && <p className="ws-muted">Loading report...</p>}
      {report && (
        <>
          <p className="ws-muted">
            {report.summary.errors} {report.summary.errors === 1 ? 'error' : 'errors'}, {report.summary.warnings} {report.summary.warnings === 1 ? 'warning' : 'warnings'}, {report.summary.passed} passed
            {report.summary.skipped ? `, ${report.summary.skipped} skipped` : ''}. Pick a part to open it on the board.
          </p>
          {group('Errors', 'err', report.errors)}
          {group('Warnings', 'warn', report.warnings)}
        </>
      )}
      <Rules embedded report={report} onChanged={reload} />
    </section>
  );
}
