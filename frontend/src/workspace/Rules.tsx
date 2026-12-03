import { useEffect, useMemo, useState } from 'react';
import type { Rule } from '../index';
import { errorText, useSession } from './context';
import { useProject } from './projects';

/** The groups rules are listed under, in this order. Anything with another category goes under "Custom rules". */
const GROUPS: { id: string; title: string; about: string }[] = [
  { id: 'voltage', title: 'Voltage', about: 'Is every part getting a voltage it can take?' },
  { id: 'current', title: 'Current', about: 'Can the supply deliver what the parts on its rail draw?' },
  { id: 'physical', title: 'Physical fit', about: 'Will the parts fit on the board and inside the enclosure?' },
  { id: 'custom', title: 'Custom rules', about: 'Rules written for one project.' },
];

const KIND: Record<Rule['kind'], string> = {
  single: 'Checks one part',
  pair: 'Checks pairs of parts',
  aggregate: 'Checks a total',
};

function RuleCard({ rule }: { rule: Rule }) {
  return (
    <li className="rl-card">
      <div className="rl-head">
        <strong>{rule.name}</strong>
        <span className={rule.severity === 'error' ? 'pill p-err' : 'pill p-warn'}>{rule.severity === 'error' ? 'Error' : 'Warning'}</span>
      </div>
      {rule.description && <p>{rule.description}</p>}
      <div className="rl-meta">
        <span className="ws-role">{KIND[rule.kind]}</span>
        <code title="The formula the check runs">{rule.formula}</code>
      </div>
    </li>
  );
}

/**
 * Rule Engine, read only for now: every rule that checks the BOM, grouped by what it is about.
 * Inside a project the project's own rules are listed too.
 */
export function Rules() {
  const { api } = useSession();
  const project = useProject();
  const [rules, setRules] = useState<Rule[] | null>(null);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [only, setOnly] = useState<string>('all');

  useEffect(() => {
    setRules(null);
    setError('');
    const load = project ? api.rules.forProject(project.id).then((r) => [...r.prebuilt, ...r.custom]) : api.rules.prebuilt();
    load.then(setRules, (e) => setError(errorText(e)));
  }, [api, project]);

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const shown = (rules ?? []).filter((r) => !q || `${r.name} ${r.description} ${r.formula}`.toLowerCase().includes(q));
    const known = new Set(GROUPS.map((g) => g.id));
    return GROUPS.map((g) => ({ ...g, rules: shown.filter((r) => (known.has(r.category) ? r.category : 'custom') === g.id) })).filter((g) => g.rules.length || (!q && g.id === 'custom' && !!project));
  }, [rules, query, project]);

  const total = rules?.length ?? 0;
  return (
    <section className="ws-page rl-page">
      <div className="ws-pagehead">
        <h1>Rules</h1>
        {rules && <span className="ws-muted">{total} {total === 1 ? 'rule' : 'rules'} check your parts</span>}
      </div>
      <p className="ws-muted">
        Every time the parts list changes, ForgeSpec runs these checks and flags what does not fit. Rules are grouped by what they look at.
      </p>

      <div className="rl-bar">
        <input type="search" placeholder="Search rules" aria-label="Search rules" value={query} onChange={(e) => setQuery(e.target.value)} />
        <div className="ws-switch" role="group" aria-label="Group">
          {[{ id: 'all', title: 'All' }, ...GROUPS].map((g) => (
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
                  <RuleCard key={r.id} rule={r} />
                ))}
              </ul>
            ) : (
              <p className="ws-muted">No custom rules in this project yet.</p>
            )}
          </section>
        ))}
      {rules && !groups.some((g) => g.rules.length) && query && <p className="ws-muted">No rule matches "{query}".</p>}
    </section>
  );
}
