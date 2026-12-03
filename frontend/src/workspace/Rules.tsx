import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import type { CompatibilityReport, Project, ReportEntry, Rule, RuleBuilderMeta, RuleInput, RuleKind, Severity } from '../index';
import { errorText, useSession } from './context';
import { Modal } from './Modal';
import { useProject, useProjects } from './projects';

/** Groups with a fixed title and order. Any other category a rule carries becomes a group of its own, named as typed. */
const KNOWN: { id: string; title: string; about: string }[] = [
  { id: 'voltage', title: 'Voltage', about: 'Is every part getting a voltage it can take?' },
  { id: 'current', title: 'Current', about: 'Can the supply deliver what the parts on its rail draw?' },
  { id: 'thermal', title: 'Temperature', about: 'Are the operating temperatures sensible?' },
  { id: 'physical', title: 'Physical fit', about: 'Will the parts fit on the board and inside the enclosure?' },
  { id: 'custom', title: 'Custom rules', about: 'Rules written for one project.' },
];

const KIND: Record<RuleKind, string> = {
  single: 'Checks one part',
  pair: 'Checks pairs of parts',
  aggregate: 'Checks a total',
};

const groupId = (category: string) => (category || 'custom').trim().toLowerCase();
const titleOf = (category: string) => KNOWN.find((g) => g.id === groupId(category))?.title ?? (category.trim().charAt(0).toUpperCase() + category.trim().slice(1));

/** What running the rule on the board's parts gave, from the compatibility report. */
function Result({ entries, path }: { entries: ReportEntry[]; path: string }) {
  const failed = entries.filter((e) => e.status === 'failed');
  if (failed.length) {
    return (
      <div className="rl-result is-fail">
        {failed.map((e, i) => (
          <p key={i}>
            <span className={e.severity === 'error' ? 'pill p-err' : 'pill p-warn'}>Failing</span> {e.message}{' '}
            {e.items.map((it) => (
              <Link key={it.id} className="cp-part" to={`${path}/bom?part=${encodeURIComponent(it.id)}`}>
                {it.designator || it.mpn}
              </Link>
            ))}
          </p>
        ))}
      </div>
    );
  }
  if (entries.some((e) => e.status === 'passed')) return <div className="rl-result"><span className="pill p-ok">Passing on this board</span></div>;
  if (entries.length) return <div className="rl-result"><span className="ws-muted">Not applicable: the parts on this board lack the data it needs.</span></div>;
  return <div className="rl-result"><span className="ws-muted">Not checked yet.</span></div>;
}

/** The library view: tick the projects that should use this rule. */
function UsedIn({ rule, projects, onToggle }: { rule: Rule; projects: Project[]; onToggle: (projectId: string, on: boolean) => void }) {
  const used = new Set(rule.project_ids ?? []);
  if (!projects.length) return null;
  return (
    <details className="rl-used">
      <summary>
        Used in {used.size} of {projects.length} {projects.length === 1 ? 'project' : 'projects'}
      </summary>
      <ul>
        {projects.map((p) => (
          <li key={p.id}>
            <label title={p.role === 'viewer' ? 'You can only view this project' : undefined}>
              <input type="checkbox" checked={used.has(p.id)} disabled={p.role === 'viewer'} onChange={(e) => onToggle(p.id, e.target.checked)} /> {p.name}
            </label>
          </li>
        ))}
      </ul>
    </details>
  );
}

interface CardProps {
  rule: Rule;
  entries?: ReportEntry[];
  path: string;
  onDelete?: () => void;
  /** In a project: switch the rule on or off for it. */
  onActive?: (on: boolean) => void;
  /** In the library: the projects that can use it. */
  projects?: Project[];
  onToggle?: (projectId: string, on: boolean) => void;
}

function RuleCard({ rule, entries, path, onDelete, onActive, projects, onToggle }: CardProps) {
  const [sure, setSure] = useState(false);
  const off = rule.active === false;
  return (
    <li className={`rl-card${off ? ' is-off' : ''}`}>
      <div className="rl-head">
        <strong>{rule.name}</strong>
        <span className={rule.severity === 'error' ? 'pill p-err' : 'pill p-warn'}>{rule.severity === 'error' ? 'Error' : 'Warning'}</span>
      </div>
      {rule.description && <p>{rule.description}</p>}
      <div className="rl-meta">
        <span className="ws-role">{KIND[rule.kind]}</span>
        <code title="The formula the check runs">{rule.formula}</code>
      </div>
      {rule.active !== undefined && (
        <label className="rl-on">
          <input type="checkbox" checked={!off} disabled={!onActive} onChange={(e) => onActive?.(e.target.checked)} /> Used in this project
        </label>
      )}
      {entries && !off && <Result entries={entries} path={path} />}
      {projects && onToggle && <UsedIn rule={rule} projects={projects} onToggle={onToggle} />}
      {onDelete && (
        <div className="rl-acts">
          {sure ? (
            <>
              <span className="ws-muted">Delete this rule?</span>
              <button type="button" className="btn ws-sm" onClick={() => setSure(false)}>
                No
              </button>
              <button type="button" className="btn ws-sm ws-btn-danger" onClick={onDelete}>
                Yes, delete
              </button>
            </>
          ) : (
            <button type="button" className="btn ws-sm" aria-label={`Delete ${rule.name}`} onClick={() => setSure(true)}>
              Delete
            </button>
          )}
        </div>
      )}
    </li>
  );
}

const NEW_GROUP = '__new';

function AddRule({ groups, note, onClose, onCreate }: { groups: string[]; note: string; onClose: () => void; onCreate: (input: RuleInput) => Promise<unknown> }) {
  const { api } = useSession();
  const [meta, setMeta] = useState<RuleBuilderMeta | null>(null);
  const [group, setGroup] = useState(groups[0] ?? NEW_GROUP);
  const [fresh, setFresh] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [severity, setSeverity] = useState<Severity>('error');
  const [kind, setKind] = useState<RuleKind>('single');
  const [appliesA, setAppliesA] = useState('');
  const [appliesB, setAppliesB] = useState('');
  const [formula, setFormula] = useState('');
  const [problems, setProblems] = useState<string[]>([]);
  const [valid, setValid] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.rules.builderMeta().then(setMeta, () => undefined);
  }, [api]);

  const input = () => ({
    name: name.trim(),
    description: description.trim() || undefined,
    category: (group === NEW_GROUP ? fresh : group).trim() || 'custom',
    severity,
    kind,
    applies_a: appliesA.trim() || undefined,
    applies_b: kind === 'single' ? undefined : appliesB.trim() || undefined,
    formula: formula.trim(),
  });
  const touched = () => (setValid(false), setProblems([]));

  const check = async () => {
    setError('');
    try {
      const r = await api.rules.check(input());
      setValid(r.valid);
      setProblems(r.errors);
    } catch (e) {
      setError(errorText(e));
    }
  };
  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await onCreate(input());
      onClose();
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };
  const part = 'a';

  return (
    <Modal title="Add a rule" onClose={onClose}>
      <form className="ws-form rl-form" onSubmit={save}>
        <p className="ws-muted">{note}</p>
        <label>
          Group
          <select value={group} onChange={(e) => setGroup(e.target.value)}>
            {groups.map((g) => (
              <option key={g} value={g}>
                {g === 'custom' ? 'Custom rules' : g}
              </option>
            ))}
            <option value={NEW_GROUP}>New group...</option>
          </select>
        </label>
        {group === NEW_GROUP && (
          <label>
            Group name
            <input value={fresh} onChange={(e) => setFresh(e.target.value)} placeholder="e.g. Aerodynamics" maxLength={40} autoFocus />
          </label>
        )}
        <label>
          Name
          <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} />
        </label>
        <label>
          What it checks
          <input value={description} onChange={(e) => setDescription(e.target.value)} maxLength={500} />
        </label>
        <div className="ws-fields rl-two">
          <label>
            Severity
            <select value={severity} onChange={(e) => setSeverity(e.target.value as Severity)}>
              <option value="error">Error</option>
              <option value="warning">Warning</option>
            </select>
          </label>
          <label>
            Kind
            <select value={kind} onChange={(e) => (setKind(e.target.value as RuleKind), touched())}>
              {(['single', 'pair', 'aggregate'] as RuleKind[]).map((k) => (
                <option key={k} value={k}>
                  {KIND[k]}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label>
          Applies to {kind === 'single' ? 'parts where (optional)' : 'part a where (optional)'}
          <input value={appliesA} onChange={(e) => (setAppliesA(e.target.value), touched())} placeholder='a.category == "mcu"' />
        </label>
        {kind !== 'single' && (
          <label>
            Compared with part b where (optional)
            <input value={appliesB} onChange={(e) => (setAppliesB(e.target.value), touched())} placeholder="a.rail == b.rail" />
          </label>
        )}
        <label>
          Must be true
          <input value={formula} onChange={(e) => (setFormula(e.target.value), touched())} required placeholder={kind === 'single' ? 'a.voltage_min <= a.voltage_max' : 'a.output_voltage <= b.voltage_max'} />
        </label>
        {meta && (
          <details className="rl-attrs">
            <summary>Values you can use</summary>
            <p className="ws-muted">Click one to add it to the formula. Functions: {meta.functions.join(', ')}</p>
            <div className="rl-chips">
              {meta.attributes.map((a) => (
                <button key={a.key} type="button" className="cp-part" title={a.description || a.label} onClick={() => (setFormula((f) => `${f}${f && !f.endsWith(' ') ? ' ' : ''}${part}.${a.key}`), touched())}>
                  {a.label}
                  {a.unit ? ` (${a.unit})` : ''}
                </button>
              ))}
            </div>
          </details>
        )}
        {problems.map((p) => (
          <p key={p} className="ws-error" role="alert">{p}</p>
        ))}
        {valid && <p className="ws-muted" role="status">The formula is valid.</p>}
        {error && <p className="ws-error" role="alert">{error}</p>}
        <div className="ws-confirm">
          <button type="button" className="btn" onClick={check} disabled={!formula.trim()}>
            Check formula
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy || !name.trim() || !formula.trim()}>
            {busy ? 'Saving...' : 'Add rule'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/**
 * Rule Engine: every rule that checks the BOM, grouped by what it is about. Inside a project each rule also shows what
 * it found on this board's actual parts, and editors can add their own rules under any group, new names included.
 */
export function Rules({ embedded = false, report: given, onChanged }: { embedded?: boolean; report?: CompatibilityReport | null; onChanged?: () => void } = {}) {
  const { api, user } = useSession();
  const project = useProject();
  const { path, projects } = useProjects();
  const [rules, setRules] = useState<Rule[] | null>(null);
  const [own, setReport] = useState<CompatibilityReport | null>(null);
  // Inside the Compatibility Report the page's own report is used, so both always agree.
  const report = embedded ? given ?? null : own;
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [only, setOnly] = useState<string>('all');
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const canEdit = project ? project.role !== 'viewer' : true; // anyone can add to their own library

  const load = useCallback(async () => {
    setError('');
    try {
      if (project) {
        const [r, rep] = await Promise.all([api.rules.forProject(project.id), embedded ? null : api.rules.report(project.id).catch(() => null)]);
        setRules([...r.prebuilt, ...r.custom]);
        if (!embedded) setReport(rep);
      } else setRules(await api.rules.library());
    } catch (e) {
      setError(errorText(e));
    }
  }, [api, project, embedded]);
  useEffect(() => {
    setRules(null);
    setReport(null);
    void load();
  }, [load]);

  const runChecks = async () => {
    if (!project) return;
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
  // Switch a rule on or off for one project; the board there is checked again.
  const toggle = async (rule: Rule, projectId: string, on: boolean) => {
    setError('');
    setRules((rs) => rs?.map((r) => (r.id !== rule.id ? r : project ? { ...r, active: on } : { ...r, project_ids: on ? [...(r.project_ids ?? []), projectId] : (r.project_ids ?? []).filter((x) => x !== projectId) })) ?? null);
    try {
      const out = await api.rules.setActive(projectId, rule.id, on);
      if (project && !embedded) setReport(out.report);
      onChanged?.();
    } catch (e) {
      setError(errorText(e));
      void load();
    }
  };
  const create = async (input: RuleInput) => {
    if (project) await api.rules.createCustom(project.id, input);
    else await api.rules.createLibrary(input);
    await load();
    onChanged?.();
  };
  const remove = async (rule: Rule) => {
    try {
      await api.rules.removeLibrary(rule.id);
      await load();
      onChanged?.();
    } catch (e) {
      setError(errorText(e));
    }
  };

  const byRule = useMemo(() => {
    const m = new Map<string, ReportEntry[]>();
    if (report) for (const e of [...report.errors, ...report.warnings, ...report.passed, ...report.skipped]) m.set(e.rule_id, [...(m.get(e.rule_id) ?? []), e]);
    return m;
  }, [report]);

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const shown = (rules ?? []).filter((r) => !q || `${r.name} ${r.description} ${r.formula} ${r.category}`.toLowerCase().includes(q));
    const ids = new Map<string, { id: string; title: string; about: string }>();
    for (const g of KNOWN) ids.set(g.id, g);
    for (const r of rules ?? []) {
      const id = groupId(r.category);
      if (!ids.has(id)) ids.set(id, { id, title: titleOf(r.category), about: 'Rules written for this project.' });
    }
    const order = [...KNOWN.map((g) => g.id), ...[...ids.keys()].filter((k) => !KNOWN.some((g) => g.id === k)).sort()];
    return order
      .map((id) => ({ ...ids.get(id)!, rules: shown.filter((r) => groupId(r.category) === id) }))
      .filter((g) => g.rules.length || (!q && g.id === 'custom' && !!project));
  }, [rules, query, project]);

  // Names offered when adding a rule: the groups that exist, with the ones the user made themselves first.
  const groupNames = useMemo(() => {
    const own = [...new Set((rules ?? []).filter((r) => !r.builtin).map((r) => titleOf(r.category)))].filter((t) => t !== 'Custom rules');
    return [...own, ...KNOWN.filter((g) => g.id !== 'custom').map((g) => g.title), 'Custom rules'].filter((v, i, a) => a.indexOf(v) === i).map((t) => (t === 'Custom rules' ? 'custom' : t));
  }, [rules]);

  const total = rules?.length ?? 0;
  const nav = [{ id: 'all', title: 'All' }, ...groups.map((g) => ({ id: g.id, title: g.title }))];
  return (
    <section className={embedded ? 'rl-page rl-embedded' : 'ws-page rl-page'}>
      <div className="ws-pagehead">
        {embedded ? <h2>Rules</h2> : <h1>Rules</h1>}
        <span className="rl-top">
          {rules && <span className="ws-muted">{total} {total === 1 ? 'rule' : 'rules'}</span>}
          {project && !embedded && (
            <button type="button" className="btn ws-sm" onClick={runChecks} disabled={busy}>
              {busy ? 'Checking...' : 'Run checks now'}
            </button>
          )}
          {canEdit && (
            <button type="button" className="btn btn-primary ws-sm" onClick={() => setAdding(true)}>
              Add rule
            </button>
          )}
        </span>
      </div>
      <p className="ws-muted">
        {project
          ? 'Every time the parts list changes, these checks run on this board\'s actual parts, rails included. Each rule shows what it found.'
          : 'Every rule you can use. Rules you add here go into your library: tick the projects that should use them. A rule added from a project\'s checks page is on in that project and shows up here too.'}
      </p>
      {report && project && !embedded && (
        <p className="rl-summary" role="status">
          <span className={report.summary.errors ? 'pill p-err' : 'pill p-ok'}>{report.summary.errors} {report.summary.errors === 1 ? 'error' : 'errors'}</span>
          <span className={report.summary.warnings ? 'pill p-warn' : 'pill p-ok'}>{report.summary.warnings} {report.summary.warnings === 1 ? 'warning' : 'warnings'}</span>
          <span className="pill p-ok">{report.summary.passed} passed</span>
        </p>
      )}

      <div className="rl-bar">
        <input type="search" placeholder="Search rules" aria-label="Search rules" value={query} onChange={(e) => setQuery(e.target.value)} />
        <div className="ws-switch" role="group" aria-label="Group">
          {nav.map((g) => (
            <button key={g.id} type="button" aria-pressed={only === g.id} onClick={() => setOnly(g.id)}>
              {g.title}
            </button>
          ))}
        </div>
      </div>

      {error && <p className="ws-error" role="alert">{error}</p>}
      {!rules && !error && <p className="ws-muted">Loading rules...</p>}

      {groups
        .filter((g) => only === 'all' || g.id === only)
        .map((g) => (
          <section key={g.id} className="rl-group" aria-labelledby={`rl-${g.id}`}>
            <header>
              <h2 id={`rl-${g.id}`}>{g.title}</h2>
              <span className="ws-role">{g.rules.length}</span>
              <span className="ws-muted">{g.about}</span>
            </header>
            {g.rules.length ? (
              <ul className="rl-list">
                {g.rules.map((r) => (
                  <RuleCard
                    key={r.id}
                    rule={r}
                    path={project ? path(project) : ''}
                    entries={project ? byRule.get(r.id) ?? [] : undefined}
                    onDelete={!r.builtin && r.created_by === user.id ? () => remove(r) : undefined}
                    onActive={project && canEdit ? (on) => toggle(r, project.id, on) : undefined}
                    projects={project ? undefined : projects}
                    onToggle={project ? undefined : (pid, on) => toggle(r, pid, on)}
                  />
                ))}
              </ul>
            ) : (
              <p className="ws-muted">No rules of your own yet.{canEdit && ' Use Add rule to write one.'}</p>
            )}
          </section>
        ))}
      {rules && !groups.some((g) => g.rules.length) && query && <p className="ws-muted">No rule matches "{query}".</p>}

      {adding && (
        <AddRule
          groups={groupNames}
          note={project ? `It is used in ${project.name} right away and is added to your rule library.` : 'It goes into your rule library. Tick the projects that should use it afterwards.'}
          onClose={() => setAdding(false)}
          onCreate={create}
        />
      )}
    </section>
  );
}
