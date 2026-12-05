import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import type { CompatibilityReport, Project, ReportEntry, Rule, RuleBuilderMeta, RuleInput, RuleKind, Severity } from '../index';
import { errorText, useSession } from './context';
import { WsIcon } from './icons';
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
/** Checks in the report whose rule is no longer listed (deleted since the last check). */
const OTHER = { id: '__other', title: 'Other checks', about: 'Found by the last check; their rule is no longer listed.' };

const KIND: Record<RuleKind, string> = {
  single: 'Checks one part',
  pair: 'Checks pairs of parts',
  aggregate: 'Checks a total',
};

const groupId = (category: string) => (category || 'custom').trim().toLowerCase();
const titleOf = (category: string) => KNOWN.find((g) => g.id === groupId(category))?.title ?? (category.trim().charAt(0).toUpperCase() + category.trim().slice(1));

/** Where a rule stands on this board. */
type Status = 'error' | 'warning' | 'pass' | 'na' | 'unchecked' | 'off';
const STATUS: Record<Status, { label: string; tone: string; glyph: string; rank: number }> = {
  error: { label: 'Failing', tone: 'p-err', glyph: '✕', rank: 0 },
  warning: { label: 'Warning', tone: 'p-warn', glyph: '!', rank: 1 },
  pass: { label: 'Passing', tone: 'p-ok', glyph: '✓', rank: 2 },
  na: { label: 'Not applicable', tone: 'p-muted', glyph: '–', rank: 3 },
  unchecked: { label: 'Not checked yet', tone: 'p-muted', glyph: '?', rank: 4 },
  off: { label: 'Off', tone: 'p-muted', glyph: '', rank: 5 },
};

function statusOf(rule: Rule, entries: ReportEntry[]): Status {
  if (rule.active === false) return 'off';
  const failed = entries.filter((e) => e.status === 'failed');
  if (failed.length) return failed.some((e) => e.severity === 'error') ? 'error' : 'warning';
  if (entries.some((e) => e.status === 'passed')) return 'pass';
  return entries.length ? 'na' : 'unchecked';
}

/** Where a rule comes from: built in for everyone, written in one project, or kept in someone's library. */
type Origin = { label: string; kind: 'builtin' | 'here' | 'project' | 'library' };
function originOf(rule: Rule, projectId: string | undefined, projects: Project[]): Origin {
  if (rule.builtin) return { label: 'Built in', kind: 'builtin' };
  if (rule.project_id && rule.project_id === projectId) return { label: 'Made in this project', kind: 'here' };
  if (rule.project_id) return { label: `Made in ${projects.find((p) => p.id === rule.project_id)?.name ?? 'another project'}`, kind: 'project' };
  return { label: 'Your library', kind: 'library' };
}

/** The filters along the top: what a tile counts, and which rules it keeps. */
type Filter = 'all' | 'error' | 'warning' | 'pass' | 'idle' | 'off' | 'builtin' | 'mine' | 'unused';
const keeps = (f: Filter, s: Status, r: Rule, userId: string) =>
  f === 'all' ||
  (f === 'idle' ? s === 'na' || s === 'unchecked' : f === 'builtin' ? r.builtin : f === 'mine' ? !r.builtin && r.created_by === userId : f === 'unused' ? !(r.project_ids ?? []).length : s === f);

/** "just now", "5 min ago", "3 h ago", or the date. */
function ago(iso: string | null | undefined): string {
  const t = iso ? Date.parse(iso) : NaN;
  if (Number.isNaN(t)) return '';
  const min = Math.round((Date.now() - t) / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  if (min < 24 * 60) return `${Math.round(min / 60)} h ago`;
  return new Date(t).toLocaleDateString();
}

/** What failed on the board, with each part a link that opens it there. */
function Failures({ entries, path }: { entries: ReportEntry[]; path: string }) {
  const failed = entries.filter((e) => e.status === 'failed');
  if (!failed.length) return null;
  return (
    <ul className="rl-fails">
      {failed.map((e, i) => (
        <li key={i} className={e.severity === 'error' ? 'is-err' : 'is-warn'}>
          <span>{e.message}</span>
          {e.items.length > 0 && (
            <span className="cp-parts">
              {e.items.map((it) => (
                <Link key={it.id} className="cp-part" to={`${path}/bom?part=${encodeURIComponent(it.id)}`} title={`Open ${it.mpn} on the board`}>
                  {it.designator || it.mpn}
                </Link>
              ))}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

/** The library view: tick the projects that should use this rule. */
function UsedIn({ rule, projects, onToggle }: { rule: Rule; projects: Project[]; onToggle: (projectId: string, on: boolean) => void }) {
  const used = new Set(rule.project_ids ?? []);
  return (
    <fieldset className="rl-used">
      <legend>Use this rule in</legend>
      <ul>
        {projects.map((p) => (
          <li key={p.id}>
            <label title={p.role === 'viewer' ? 'You can only view this project' : undefined}>
              <input type="checkbox" checked={used.has(p.id)} disabled={p.role === 'viewer'} onChange={(e) => onToggle(p.id, e.target.checked)} /> {p.name}
            </label>
          </li>
        ))}
      </ul>
    </fieldset>
  );
}

interface ItemProps {
  rule: Rule;
  origin: Origin;
  status: Status | null;
  entries: ReportEntry[];
  path: string;
  selected: boolean;
  onSelect: () => void;
  /** In a project, for a rule it does not use yet: put it in. */
  onAdd?: () => void;
  /** In a project: switch the rule on or off for it. */
  onActive?: (on: boolean) => void;
  /** In the library: "Used in 2 of 5 projects". */
  used?: string;
}

/** One rule in the middle list: where it stands, its name and its switch. Everything else is in the panel beside it. */
function RuleItem({ rule, origin, status, entries, path, selected, onSelect, onAdd, onActive, used }: ItemProps) {
  const s = status ? STATUS[status] : null;
  const inProject = rule.active !== undefined && !onAdd;
  return (
    <li className={`rl-row${status ? ` is-${status}` : ''}${selected ? ' is-sel' : ''}`}>
      <div className="rl-rowhead">
        {s && (
          <span className={`rl-status ${s.tone}`} title={s.label} aria-hidden="true">
            {s.glyph}
          </span>
        )}
        <button type="button" className="rl-name" aria-pressed={selected} onClick={onSelect}>
          <strong>{rule.name}</strong>
          {rule.description && <span className="rl-desc">{rule.description}</span>}
        </button>
        <span className="rl-badges">
          <span className={`rl-origin is-${origin.kind}`}>{origin.label}</span>
          {s && status !== 'off' && status !== 'pass' && <span className={`pill ${s.tone}`}>{s.label}</span>}
          <span className={`rl-sev is-${rule.severity}`} title={rule.severity === 'error' ? 'A failure is an error' : 'A failure is a warning'}>
            {rule.severity === 'error' ? 'Error' : 'Warning'}
          </span>
          {used && (
            <button type="button" className="rl-usedbtn" onClick={onSelect}>
              {used}
            </button>
          )}
        </span>
        {inProject && (
          <label className="rl-switch" title={onActive ? (rule.active ? 'On in this project: click to switch off' : 'Off in this project: click to switch on') : 'Only editors can switch rules'}>
            <input type="checkbox" role="switch" checked={rule.active !== false} disabled={!onActive} onChange={(e) => onActive?.(e.target.checked)} aria-label={`Use ${rule.name} in this project`} />
            <span aria-hidden="true" />
          </label>
        )}
        {onAdd && (
          <button type="button" className="btn ws-sm rl-add" onClick={onAdd} aria-label={`Use ${rule.name} in this project`}>
            <WsIcon name="plus" />
            Use here
          </button>
        )}
      </div>
      {status !== 'off' && <Failures entries={entries} path={path} />}
    </li>
  );
}

interface DetailProps {
  rule: Rule;
  origin: Origin;
  group: string;
  status: Status | null;
  entries: ReportEntry[];
  path: string;
  onAdd?: () => void;
  onActive?: (on: boolean) => void;
  onDelete?: () => void;
  projects?: Project[];
  onToggle?: (projectId: string, on: boolean) => void;
}

/** The picked rule in full, beside the list: what it checks, where it fails, and what you can do with it. */
function RuleDetail({ rule, origin, group, status, entries, path, onAdd, onActive, onDelete, projects, onToggle }: DetailProps) {
  const [sure, setSure] = useState(false);
  useEffect(() => setSure(false), [rule.id]);
  const s = status ? STATUS[status] : null;
  const inProject = rule.active !== undefined && !onAdd;
  const passed = entries.filter((e) => e.status === 'passed').length;
  return (
    <article className="rl-detail" aria-label={`About ${rule.name}`}>
      <header>
        {s && <span className={`pill ${s.tone}`}>{s.label}</span>}
        <h2>{rule.name}</h2>
        {rule.description && <p>{rule.description}</p>}
      </header>

      {inProject && (
        <label className="rl-detail-switch">
          <span>
            <b>{rule.active !== false ? 'Used in this project' : 'Not used in this project'}</b>
            <small>{rule.active !== false ? 'Checked every time the parts list changes.' : 'Switch it on to check the board with it.'}</small>
          </span>
          <span className="rl-switch">
            <input type="checkbox" role="switch" checked={rule.active !== false} disabled={!onActive} onChange={(e) => onActive?.(e.target.checked)} aria-label={`${rule.name}: used in this project`} />
            <span aria-hidden="true" />
          </span>
        </label>
      )}
      {onAdd && (
        <button type="button" className="btn btn-primary ws-sm rl-detail-add" onClick={onAdd}>
          <WsIcon name="plus" />
          Add to this project
        </button>
      )}

      {status && status !== 'off' && (
        <section className="rl-detail-sec">
          <h3>On this board</h3>
          {status === 'error' || status === 'warning' ? (
            <Failures entries={entries} path={path} />
          ) : status === 'pass' ? (
            <p className="rl-ok">Passes on {passed === 1 ? '1 check' : `${passed} checks`}.</p>
          ) : status === 'na' ? (
            <p className="ws-muted">The parts on this board lack the data this rule needs.</p>
          ) : (
            <p className="ws-muted">Not checked yet. Use Check again.</p>
          )}
        </section>
      )}

      <section className="rl-detail-sec">
        <h3>How it checks</h3>
        <dl className="rl-facts">
          <div>
            <dt>Group</dt>
            <dd>{group}</dd>
          </div>
          <div>
            <dt>Checks</dt>
            <dd>{KIND[rule.kind]}</dd>
          </div>
          <div>
            <dt>A failure is</dt>
            <dd>{rule.severity === 'error' ? 'An error' : 'A warning'}</dd>
          </div>
          <div>
            <dt>Source</dt>
            <dd>{origin.label}</dd>
          </div>
        </dl>
        {rule.applies_a && (
          <div className="rl-code">
            <span>{rule.kind === 'single' ? 'Applies to parts where' : 'Part a where'}</span>
            <code>{rule.applies_a}</code>
          </div>
        )}
        {rule.kind !== 'single' && rule.applies_b && (
          <div className="rl-code">
            <span>Part b where</span>
            <code>{rule.applies_b}</code>
          </div>
        )}
        {rule.formula && (
          <div className="rl-code">
            <span>Must be true</span>
            <code>{rule.formula}</code>
          </div>
        )}
      </section>

      {projects && onToggle && projects.length > 0 && <UsedIn rule={rule} projects={projects} onToggle={onToggle} />}

      {onDelete && (
        <div className="rl-acts">
          {sure ? (
            <>
              <span className="ws-muted">Delete this rule from every project?</span>
              <button type="button" className="btn ws-sm" onClick={() => setSure(false)}>
                No
              </button>
              <button type="button" className="btn ws-sm ws-btn-danger" onClick={onDelete}>
                Yes, delete
              </button>
            </>
          ) : (
            <button type="button" className="btn ws-sm ws-danger" aria-label={`Delete ${rule.name}`} onClick={() => setSure(true)}>
              Delete rule
            </button>
          )}
        </div>
      )}
    </article>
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
 * Rules and checks, one page. In a project every rule shows what it found on this board's actual parts and can be
 * switched on or off there; the tiles on top count the results and filter by them. Outside a project it is the rule
 * library: every rule you can use, and the projects each one is ticked into.
 */
export function Rules() {
  const { api, user } = useSession();
  const project = useProject();
  const { path, projects } = useProjects();
  const [rules, setRules] = useState<Rule[] | null>(null);
  const [report, setReport] = useState<CompatibilityReport | null>(null);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [only, setOnly] = useState<string>('all');
  const [filter, setFilter] = useState<Filter>('all');
  // In a project: the rules it uses, or the other rules it could use.
  const [tab, setTab] = useState<'used' | 'available'>('used');
  const [moved, setMoved] = useState<{ rule: Rule; on: boolean } | null>(null);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const canEdit = project ? project.role !== 'viewer' : true; // anyone can add to their own library

  const load = useCallback(async () => {
    setError('');
    try {
      if (project) {
        const [r, rep] = await Promise.all([api.rules.forProject(project.id), api.rules.report(project.id).catch(() => null)]);
        setRules([...r.prebuilt, ...r.custom]);
        setReport(rep);
      } else setRules(await api.rules.library());
    } catch (e) {
      setError(errorText(e));
    }
  }, [api, project]);
  useEffect(() => {
    setRules(null);
    setReport(null);
    setFilter('all');
    setOnly('all');
    setTab('used');
    setMoved(null);
    void load();
  }, [load]);

  const recheck = async () => {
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
    if (project) setMoved({ rule, on });
    try {
      const out = await api.rules.setActive(projectId, rule.id, on);
      if (project && out?.report) setReport(out.report);
    } catch (e) {
      setError(errorText(e));
      void load();
    }
  };
  const create = async (input: RuleInput) => {
    if (project) await api.rules.createCustom(project.id, input);
    else await api.rules.createLibrary(input);
    await load();
  };
  const remove = async (rule: Rule) => {
    try {
      await api.rules.removeLibrary(rule.id);
      await load();
    } catch (e) {
      setError(errorText(e));
    }
  };

  const byRule = useMemo(() => {
    const m = new Map<string, ReportEntry[]>();
    if (report) for (const e of [...report.errors, ...report.warnings, ...report.passed, ...report.skipped]) m.set(e.rule_id, [...(m.get(e.rule_id) ?? []), e]);
    return m;
  }, [report]);

  // Every rule with where it stands, plus a stand-in for checks whose rule has gone.
  const all = useMemo(() => {
    const inTab = (r: Rule) => !project || (tab === 'used' ? r.active !== false : r.active === false);
    const listed = (rules ?? []).filter(inTab).map((r) => ({ rule: r, entries: byRule.get(r.id) ?? [] }));
    const known = new Set(listed.map((x) => x.rule.id));
    const orphans = project && tab === 'used'
      ? [...byRule.entries()]
          .filter(([id, es]) => !known.has(id) && es.some((e) => e.status === 'failed'))
          .map(([id, es]) => ({ rule: { id, project_id: null, name: es[0]!.rule_name, description: '', category: OTHER.id, severity: es[0]!.severity, kind: 'single', applies_a: '', applies_b: '', formula: '', enabled: true, builtin: true, created_at: '', updated_at: '' } as Rule, entries: es }))
      : [];
    return [...listed, ...orphans].map((x) => ({ ...x, status: project && tab === 'used' ? statusOf(x.rule, x.entries) : null }));
  }, [rules, byRule, project, tab]);
  const usedCount = (rules ?? []).filter((r) => r.active !== false).length;
  const availableCount = (rules ?? []).length - usedCount;

  const counts = useMemo(() => {
    const c: Record<Filter, number> = { all: all.length, error: 0, warning: 0, pass: 0, idle: 0, off: 0, builtin: 0, mine: 0, unused: 0 };
    for (const x of all) {
      for (const f of ['error', 'warning', 'pass', 'idle', 'off', 'builtin', 'mine', 'unused'] as Filter[]) if (keeps(f, x.status ?? 'unchecked', x.rule, user.id)) c[f]++;
    }
    return c;
  }, [all, user.id]);

  const q = query.trim().toLowerCase();
  const matching = all.filter((x) => (!q || `${x.rule.name} ${x.rule.description} ${x.rule.formula} ${x.rule.category}`.toLowerCase().includes(q)) && keeps(filter, x.status ?? 'unchecked', x.rule, user.id));

  const groups = useMemo(() => {
    const ids = new Map<string, { id: string; title: string; about: string }>();
    for (const g of KNOWN) ids.set(g.id, g);
    for (const x of all) {
      const id = groupId(x.rule.category);
      if (!ids.has(id)) ids.set(id, id === OTHER.id ? OTHER : { id, title: titleOf(x.rule.category), about: 'Rules written by you and your team.' });
    }
    const extra = [...ids.keys()].filter((k) => !KNOWN.some((g) => g.id === k) && k !== OTHER.id).sort();
    return [...KNOWN.map((g) => g.id), ...extra, OTHER.id]
      .filter((id) => ids.has(id))
      .map((id) => {
        const mine = all.filter((x) => groupId(x.rule.category) === id);
        return { ...ids.get(id)!, total: mine.length, failing: mine.filter((x) => x.status === 'error' || x.status === 'warning').length };
      })
      .filter((g) => g.total || (g.id === 'custom' && !!project && tab === 'used'));
  }, [all, project, tab]);

  const shown = groups
    .filter((g) => only === 'all' || g.id === only)
    .map((g) => ({
      ...g,
      rows: matching.filter((x) => groupId(x.rule.category) === g.id).sort((a, b) => (a.status && b.status ? STATUS[a.status].rank - STATUS[b.status].rank : 0)),
    }))
    .filter((g) => g.rows.length || (!q && filter === 'all' && g.id === 'custom' && !!project && tab === 'used'));

  // Names offered when adding a rule: the groups that exist, with the ones the user made themselves first.
  const groupNames = useMemo(() => {
    const own = [...new Set((rules ?? []).filter((r) => !r.builtin).map((r) => titleOf(r.category)))].filter((t) => t !== 'Custom rules');
    return [...own, ...KNOWN.filter((g) => g.id !== 'custom').map((g) => g.title), 'Custom rules'].filter((v, i, a) => a.indexOf(v) === i).map((t) => (t === 'Custom rules' ? 'custom' : t));
  }, [rules]);

  const tiles: { id: Filter; label: string; tone: string }[] = project
    ? tab === 'available'
      ? []
      : [
        { id: 'all', label: 'All rules', tone: '' },
        { id: 'error', label: 'Errors', tone: counts.error ? 'is-err' : '' },
        { id: 'warning', label: 'Warnings', tone: counts.warning ? 'is-warn' : '' },
        { id: 'pass', label: 'Passing', tone: counts.pass ? 'is-ok' : '' },
        { id: 'idle', label: 'Not applicable', tone: '' },
      ]
    : [
        { id: 'all', label: 'All rules', tone: '' },
        { id: 'builtin', label: 'Built in', tone: '' },
        { id: 'mine', label: 'Made by you', tone: '' },
        { id: 'unused', label: 'Not used yet', tone: '' },
      ];
  const filtered = q || filter !== 'all' || only !== 'all';
  // The rule open in the side panel: the one picked, else the first one listed.
  const visible = shown.flatMap((g) => g.rows);
  const current = visible.find((x) => x.rule.id === picked) ?? visible[0] ?? null;
  const addOf = (r: Rule) => (project && canEdit && tab === 'available' ? () => toggle(r, project.id, true) : undefined);
  const activeOf = (r: Rule, gid: string) => (project && canEdit && gid !== OTHER.id && tab === 'used' ? (on: boolean) => toggle(r, project.id, on) : undefined);
  const checked = ago(report?.evaluated_at);

  return (
    <section className="ws-page rl-page">
      <header className="rl-hero">
        <div>
          <h1>{project ? 'Rules and checks' : 'Global rule library'}</h1>
          <p className="ws-muted">
            {project
              ? `The rules ${project.name} uses run on its parts every time the parts list changes. Global rules from your library can be added here too.`
              : 'Global rules: the built-in ones and every rule you wrote. A rule added here is in no project yet: open it and tick the projects that should use it. Rules added inside a project are on there and show up here too.'}
          </p>
        </div>
        <div className="rl-top">
          {project && checked && <span className="ws-muted rl-when">Checked {checked}</span>}
          {project && canEdit && (
            <button type="button" className="btn ws-sm" onClick={recheck} disabled={busy}>
              {busy ? 'Checking...' : 'Check again'}
            </button>
          )}
          {canEdit && (
            <button type="button" className="btn btn-primary ws-sm" onClick={() => setAdding(true)}>
              <WsIcon name="plus" />
              Add rule
            </button>
          )}
        </div>
      </header>

      {error && <p className="ws-error" role="alert">{error}</p>}

      {project && rules && (
        <div className="rl-tabs" role="tablist" aria-label="Which rules">
          <button type="button" role="tab" aria-selected={tab === 'used'} onClick={() => (setTab('used'), setFilter('all'), setOnly('all'))}>
            <span>Used in this project</span>
            <b>{usedCount}</b>
            <small>Checked on every change</small>
          </button>
          <button type="button" role="tab" aria-selected={tab === 'available'} onClick={() => (setTab('available'), setFilter('all'), setOnly('all'))}>
            <span>Available to add</span>
            <b>{availableCount}</b>
            <small>Global rules this project does not use</small>
          </button>
        </div>
      )}
      {moved && project && (
        <p className="rl-moved" role="status">
          <span>
            <strong>{moved.rule.name}</strong> {moved.on ? 'is now used in this project.' : 'is no longer used here. It stays in your global library.'}
          </span>
          <button type="button" className="ws-link" onClick={() => (toggle({ ...moved.rule, active: moved.on }, project.id, !moved.on), setMoved(null))}>
            Undo
          </button>
          <button type="button" className="ws-iconbtn" aria-label="Dismiss" onClick={() => setMoved(null)}>
            <WsIcon name="close" />
          </button>
        </p>
      )}

      {rules && tiles.length > 0 && (
        <div className="rl-tiles" role="group" aria-label="Filter by result">
          {tiles.map((t) => (
            <button key={t.id} type="button" className={`rl-tile ${t.tone}`} aria-pressed={filter === t.id} onClick={() => setFilter(filter === t.id && t.id !== 'all' ? 'all' : t.id)}>
              <b>{counts[t.id]}</b> <span>{t.label}</span>
            </button>
          ))}
        </div>
      )}

      <div className="rl-layout">
        <aside className="rl-side" aria-label="Rule groups">
          <input type="search" placeholder="Search rules" aria-label="Search rules" value={query} onChange={(e) => setQuery(e.target.value)} />
          <nav className="rl-groups">
            {[{ id: 'all', title: 'All groups', total: all.length, failing: counts.error + counts.warning }, ...groups].map((g) => (
              <button key={g.id} type="button" aria-label={g.title} aria-pressed={only === g.id} onClick={() => setOnly(g.id)}>
                <span>{g.title}</span>
                {g.failing > 0 && project && <i className="rl-bad" title={`${g.failing} failing`}>{g.failing}</i>}
                <small>{g.total}</small>
              </button>
            ))}
          </nav>
        </aside>

        <div className="rl-main" role="region" aria-label="Rule list">
          {!rules && !error && <p className="ws-muted">Loading rules...</p>}
          {shown.map((g) => (
            <section key={g.id} className="rl-group" aria-labelledby={`rl-${g.id}`}>
              <header>
                <h2 id={`rl-${g.id}`}>{g.title}</h2>
                <span className="ws-muted">{g.about}</span>
              </header>
              {g.rows.length ? (
                <ul className="rl-rows">
                  {g.rows.map(({ rule: r, entries, status }) => (
                    <RuleItem
                      key={r.id}
                      rule={r}
                      origin={originOf(r, project?.id, projects)}
                      status={status}
                      entries={entries}
                      path={project ? path(project) : ''}
                      selected={current?.rule.id === r.id}
                      onSelect={() => setPicked(r.id)}
                      onAdd={addOf(r)}
                      onActive={activeOf(r, g.id)}
                      used={project ? undefined : `Used in ${(r.project_ids ?? []).length} of ${projects.length} ${projects.length === 1 ? 'project' : 'projects'}`}
                    />
                  ))}
                </ul>
              ) : (
                <p className="rl-empty">No rules of your own yet.{canEdit && ' Use Add rule to write one.'}</p>
              )}
            </section>
          ))}
          {rules && !shown.length && (
            <div className="rl-none">
              <p>{project && tab === 'available' && !q && !availableCount ? 'This project already uses every rule you have.' : `No rule matches ${q ? `"${query}"` : 'this filter'}.`}</p>
              {filtered && (
                <button type="button" className="btn ws-sm" onClick={() => (setQuery(''), setFilter('all'), setOnly('all'))}>
                  Show all rules
                </button>
              )}
            </div>
          )}
        </div>

        <aside className="rl-pane" aria-label="Rule details">
          {current ? (
            <RuleDetail
              rule={current.rule}
              origin={originOf(current.rule, project?.id, projects)}
              group={groups.find((g) => g.id === groupId(current.rule.category))?.title ?? titleOf(current.rule.category)}
              status={current.status}
              entries={current.entries}
              path={project ? path(project) : ''}
              onAdd={addOf(current.rule)}
              onActive={activeOf(current.rule, groupId(current.rule.category))}
              onDelete={!current.rule.builtin && current.rule.created_by === user.id ? () => remove(current.rule) : undefined}
              projects={project ? undefined : projects}
              onToggle={project ? undefined : (pid, on) => toggle(current.rule, pid, on)}
            />
          ) : (
            rules && <p className="ws-muted rl-pane-empty">Pick a rule to see what it checks.</p>
          )}
        </aside>
      </div>

      {adding && (
        <AddRule
          groups={groupNames}
          note={project ? `It is made for ${project.name} and used here right away. It also shows up in your global rule library, so other projects can use it too.` : 'It goes into your rule library. Tick the projects that should use it afterwards.'}
          onClose={() => setAdding(false)}
          onCreate={create}
        />
      )}
    </section>
  );
}
