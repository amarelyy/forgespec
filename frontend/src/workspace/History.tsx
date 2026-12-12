import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import type { FieldChange, SnapshotItem, VersionDiff, VersionSummary } from '../index';
import { errorText, money, useSession } from './context';
import { WsIcon } from './icons';
import { Modal } from './Modal';
import { useProject, useProjects } from './projects';

/** The uncommitted board, as a side of a comparison. */
const WORKING = 'working';

const FIELD: Record<string, string> = {
  designator: 'Ref',
  quantity: 'Qty',
  rail: 'Rail',
  unit_price: 'Unit price',
  status: 'Status',
  mpn: 'Part number',
  name: 'Name',
  manufacturer: 'Manufacturer',
  category: 'Category',
  component_id: 'Component',
};
const fieldName = (f: string) => FIELD[f] ?? (f.startsWith('specs.') ? f.slice(6).replace(/_/g, ' ') : f.replace(/_/g, ' '));
const show = (field: string, v: unknown) => {
  if (v === null || v === undefined || v === '') return '—';
  if (field === 'unit_price' && typeof v === 'number') return money(v);
  if (field === 'rail') return String(v) || 'Default rail';
  return String(v);
};

function when(iso: string) {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return '';
  const min = Math.round((Date.now() - t) / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  if (min < 24 * 60) return `${Math.round(min / 60)} h ago`;
  if (min < 7 * 24 * 60) return `${Math.round(min / 1440)} d ago`;
  return new Date(t).toLocaleDateString();
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('') || '?';

/** One part on one side of the comparison. `changed` names the fields to mark. */
function PartCell({ item, changed, tone }: { item: SnapshotItem | null; changed?: Set<string>; tone: 'add' | 'del' | 'mod' }) {
  if (!item) return <div className="vh-cell is-empty" aria-hidden="true" />;
  const mark = (f: string) => (changed?.has(f) ? ' is-changed' : '');
  const specs = Object.entries(item.specs).filter(([k]) => !changed || changed.has(`specs.${k}`));
  return (
    <div className={`vh-cell is-${tone}`}>
      <div className="vh-cellhead">
        <b className={mark('designator')}>{item.designator || '—'}</b>
        <span className="mono">{item.mpn}</span>
      </div>
      <small className="ws-muted">{[item.manufacturer, item.name].filter(Boolean).join(' · ')}</small>
      <dl>
        <div className={mark('quantity')}><dt>Qty</dt><dd>{item.quantity}</dd></div>
        <div className={mark('rail')}><dt>Rail</dt><dd>{item.rail || 'Default'}</dd></div>
        <div className={mark('unit_price')}><dt>Price</dt><dd>{show('unit_price', item.unit_price)}</dd></div>
        <div className={mark('status')}><dt>Status</dt><dd>{item.status}</dd></div>
        {changed &&
          specs.map(([k, v]) => (
            <div key={k} className="is-changed"><dt>{fieldName(`specs.${k}`)}</dt><dd>{v}</dd></div>
          ))}
      </dl>
    </div>
  );
}

function Changes({ changes }: { changes: FieldChange[] }) {
  return (
    <ul className="vh-changes">
      {changes.map((c) => (
        <li key={c.field}>
          <span>{fieldName(c.field)}</span> <del>{show(c.field, c.previous)}</del> <span aria-hidden="true">→</span> <ins>{show(c.field, c.current)}</ins>
        </li>
      ))}
    </ul>
  );
}

/** Commits on the left, newest first; the two picked versions side by side on the right. */
export function History() {
  const project = useProject()!;
  const { api } = useSession();
  const { path } = useProjects();
  const canEdit = project.role !== 'viewer';
  const [versions, setVersions] = useState<VersionSummary[] | null>(null);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState(WORKING);
  const [diff, setDiff] = useState<VersionDiff | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [committing, setCommitting] = useState(false);

  const load = useCallback(async () => {
    setError('');
    try {
      const list = await api.versions.list(project.id);
      setVersions(list);
      // Start with what changed since the last commit.
      setFrom(list[0]?.id ?? '');
      setTo(WORKING);
    } catch (e) {
      setError(errorText(e));
    }
  }, [api, project.id]);
  useEffect(() => void load(), [load]);

  useEffect(() => {
    if (!from || !to || from === to) return setDiff(null);
    let live = true;
    setBusy(true);
    api.versions
      .compare(project.id, from, to)
      .then((d) => live && setDiff(d), (e) => live && setError(errorText(e)))
      .finally(() => live && setBusy(false));
    return () => {
      live = false;
    };
  }, [api, project.id, from, to]);

  const label = (id: string) => (id === WORKING ? 'Current board' : versions?.find((v) => v.id === id) ? `v${versions.find((v) => v.id === id)!.number}` : '');
  /** Click a commit: show what it changed against the one before it. */
  const pick = (v: VersionSummary) => {
    const i = versions!.indexOf(v);
    const before = versions![i + 1];
    if (before) {
      setFrom(before.id);
      setTo(v.id);
    } else {
      setFrom(v.id);
      setTo(WORKING);
    }
  };
  const swap = () => {
    if (from === WORKING || !to) return;
    setFrom(to);
    setTo(from);
  };

  const rows = useMemo(() => {
    if (!diff) return [];
    return [
      ...diff.modified.map((m) => ({ key: m.item_id, tone: 'mod' as const, left: m.previous, right: m.current, changes: m.changes })),
      ...diff.added.map((i) => ({ key: i.item_id, tone: 'add' as const, left: null, right: i, changes: [] as FieldChange[] })),
      ...diff.removed.map((i) => ({ key: i.item_id, tone: 'del' as const, left: i, right: null, changes: [] as FieldChange[] })),
    ];
  }, [diff]);
  const changedCount = diff ? diff.added.length + diff.removed.length + diff.modified.length : 0;

  return (
    <section className="ws-page vh-page">
      <header className="rl-hero">
        <div>
          <h1>Version history</h1>
          <p className="ws-muted">Every commit of {project.name}, who made it and when. Pick two versions to see what changed between them, side by side.</p>
        </div>
        {canEdit && (
          <button type="button" className="btn btn-primary ws-sm" onClick={() => setCommitting(true)}>
            <WsIcon name="plus" />
            Commit current board
          </button>
        )}
      </header>

      {error && <p className="ws-error" role="alert">{error}</p>}
      {!versions && !error && <p className="ws-muted">Loading history...</p>}

      {versions?.length === 0 && (
        <div className="rl-none">
          <p>No versions yet. A commit saves the parts list as it is now, so you can compare against it later.</p>
          <span className="rl-top">
            {canEdit && (
              <button type="button" className="btn btn-primary ws-sm" onClick={() => setCommitting(true)}>
                Commit the first version
              </button>
            )}
            <Link className="btn ws-sm" to={`${path(project)}/bom`}>
              Back to the board
            </Link>
          </span>
        </div>
      )}

      {!!versions?.length && (
        <div className="vh-layout">
          <aside className="vh-side" aria-label="Commits">
            <ol className="vh-commits">
              <li>
                <button type="button" className={`vh-commit is-working${to === WORKING && from === versions[0]!.id ? ' is-on' : ''}`} onClick={() => (setFrom(versions[0]!.id), setTo(WORKING))}>
                  <span className="vh-dot" aria-hidden="true" />
                  <span className="vh-text">
                    <strong>Current board</strong>
                    <small>Changes not committed yet</small>
                  </span>
                </button>
              </li>
              {versions.map((v, i) => {
                const on = to === v.id && (versions[i + 1] ? from === versions[i + 1]!.id : true);
                return (
                  <li key={v.id}>
                    <button type="button" className={`vh-commit${on ? ' is-on' : ''}`} onClick={() => pick(v)} aria-label={`v${v.number}: ${v.summary}`}>
                      <span className="vh-avatar" title={v.author_name} aria-hidden="true">
                        {initials(v.author_name)}
                      </span>
                      <span className="vh-text">
                        <strong>{v.summary}</strong>
                        <small>
                          <b>v{v.number}</b> · {v.author_name} · <time dateTime={v.created_at} title={new Date(v.created_at).toLocaleString()}>{when(v.created_at)}</time> · {v.item_count} parts
                        </small>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </aside>

          <div className="vh-main">
            <div className="vh-bar" role="group" aria-label="Compare versions">
              <label>
                From
                <select value={from} onChange={(e) => setFrom(e.target.value)}>
                  {versions.map((v) => (
                    <option key={v.id} value={v.id}>
                      v{v.number}: {v.summary}
                    </option>
                  ))}
                </select>
              </label>
              <button type="button" className="ws-iconbtn vh-swap" onClick={swap} disabled={to === WORKING} title="Swap the two sides" aria-label="Swap the two sides">
                ⇄
              </button>
              <label>
                To
                <select value={to} onChange={(e) => setTo(e.target.value)}>
                  <option value={WORKING}>Current board (not committed)</option>
                  {versions.map((v) => (
                    <option key={v.id} value={v.id}>
                      v{v.number}: {v.summary}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {from === to && <p className="ws-muted">Pick two different versions to compare.</p>}
            {busy && !diff && <p className="ws-muted">Comparing...</p>}
            {diff && from !== to && (
              <>
                <p className="vh-sum" role="status">
                  <span className="pill p-ok">+{diff.added.length} added</span>
                  <span className="pill p-err">−{diff.removed.length} removed</span>
                  <span className="pill p-warn">{diff.modified.length} changed</span>
                  <span className="ws-muted">{diff.unchanged} unchanged</span>
                </p>
                {changedCount === 0 ? (
                  <div className="rl-none">
                    <p>
                      {label(from)} and {label(to)} have the same parts list.
                    </p>
                  </div>
                ) : (
                  <div className="vh-diff" role="table" aria-label={`${label(from)} compared with ${label(to)}`}>
                    <div className="vh-row vh-head" role="row">
                      <div role="columnheader">
                        {label(from)}
                        {diff.from.version && <small> · {diff.from.version.author_name}</small>}
                      </div>
                      <div role="columnheader">
                        {label(to)}
                        {diff.to.version && <small> · {diff.to.version.author_name}</small>}
                      </div>
                    </div>
                    {rows.map((r) => (
                      <div key={r.key} className={`vh-row is-${r.tone}`} role="row">
                        <div role="cell">
                          <PartCell item={r.left} changed={r.tone === 'mod' ? new Set(r.changes.map((c) => c.field)) : undefined} tone={r.tone} />
                        </div>
                        <div role="cell">
                          <PartCell item={r.right} changed={r.tone === 'mod' ? new Set(r.changes.map((c) => c.field)) : undefined} tone={r.tone} />
                        </div>
                        <div className="vh-note">
                          <span className={`vh-tag is-${r.tone}`}>{r.tone === 'add' ? 'Added' : r.tone === 'del' ? 'Removed' : 'Changed'}</span>
                          {r.tone === 'mod' && <Changes changes={r.changes} />}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {committing && (
        <CommitDialog
          onClose={() => setCommitting(false)}
          onCommit={async (summary) => {
            await api.versions.commit(project.id, summary || undefined);
            await load();
          }}
        />
      )}
    </section>
  );
}

function CommitDialog({ onClose, onCommit }: { onClose: () => void; onCommit: (summary: string) => Promise<void> }) {
  const [summary, setSummary] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await onCommit(summary.trim());
      onClose();
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };
  return (
    <Modal title="Commit version" onClose={onClose}>
      <form className="ws-form" onSubmit={submit}>
        <label>
          What changed? (optional)
          <input value={summary} onChange={(e) => setSummary(e.target.value)} maxLength={300} placeholder="Left empty, it is written for you" autoFocus />
        </label>
        {error && <p className="ws-error" role="alert">{error}</p>}
        <button type="submit" className="btn btn-primary ws-sm" disabled={busy}>
          {busy ? 'Committing...' : 'Commit'}
        </button>
      </form>
    </Modal>
  );
}
