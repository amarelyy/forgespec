import { FormEvent, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import type { BomItem, SubAssembly } from '../index';
import { errorText, useSession } from './context';
import { WsIcon } from './icons';
import { layoutBoard, Point, RailGeo, railLabel } from './layout';
import { useProject, useProjects } from './projects';
import { boardBottom, captureLayout, placeImport } from './subAssembly';
import { updateStored } from './useStored';

const read = <T,>(key: string, fallback: T): T => {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
};

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const day = (iso: string) => {
  const t = Date.parse(iso);
  return Number.isNaN(t) ? '' : new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
};
/** Rails in the order they first appear, each with its parts. */
function byRail<T extends { rail: string }>(xs: T[]): [string, T[]][] {
  const m = new Map<string, T[]>();
  for (const x of xs) m.set(x.rail, [...(m.get(x.rail) ?? []), x]);
  return [...m];
}

/** Saved groups of parts: browse them and add one to this project, or save a new one from this project's parts. */
export function SubAssemblies() {
  const project = useProject()!;
  const id = project.id;
  const canEdit = project.role !== 'viewer';
  const { api } = useSession();
  const { path, projects } = useProjects();
  const navigate = useNavigate();
  const [tab, setTab] = useState<'saved' | 'new'>('saved');
  const [saved, setSaved] = useState<SubAssembly[] | null>(null);
  const [items, setItems] = useState<BomItem[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState('');

  const load = () =>
    api.subAssemblies.list().then((list) => {
      setSaved(list);
      return list;
    }, (e) => (setError(errorText(e)), [] as SubAssembly[]));
  useEffect(() => {
    void load().then((list) => setOpen((o) => o ?? list[0]?.id ?? null));
    api.bom.list(id).then((r) => setItems(r.items), (e) => setError(errorText(e)));
  }, [api, id]); // eslint-disable-line react-hooks/exhaustive-deps

  const add = async (s: SubAssembly) => {
    setError('');
    setBusy(s.id);
    try {
      const r = await api.subAssemblies.importInto(id, s.id);
      const current = layoutBoard(items, read<string[]>(`fs.rails.${id}`, []), read<Record<string, Point>>(`fs.board.${id}`, {}), read<Record<string, RailGeo>>(`fs.railgeo.${id}`, {}));
      const placed = placeImport(r.layout ?? {}, r.created_ids, items.length ? boardBottom(current) : 0, new Set(current.map((l) => l.rail)));
      updateStored<Record<string, Point>>(`fs.board.${id}`, {}, (old) => ({ ...old, ...placed.positions }));
      updateStored<Record<string, RailGeo>>(`fs.railgeo.${id}`, {}, (old) => ({ ...old, ...placed.rails }));
      updateStored<[string, string][]>(`fs.links.${id}`, [], (old) => [...old, ...placed.links]);
      navigate(`${path(project)}/bom`);
    } catch (err) {
      setError(errorText(err));
      setBusy('');
    }
  };

  const remove = async (s: SubAssembly) => {
    setError('');
    try {
      await api.subAssemblies.remove(s.id);
      const next = (saved ?? []).filter((x) => x.id !== s.id);
      setSaved(next);
      setOpen(next[0]?.id ?? null);
      setNotice(`Deleted "${s.name}".`);
    } catch (err) {
      setError(errorText(err));
    }
  };

  const created = async (newId: string, name: string) => {
    await load();
    setOpen(newId);
    setTab('saved');
    setNotice(`Saved "${name}". Add it to any of your projects from here.`);
  };

  return (
    <section className="ws-page sa-page">
      <header className="rl-hero">
        <div>
          <h1>Sub-assemblies</h1>
          <p className="ws-muted">A sub-assembly is a tested group of parts, saved with its rails and wires. Save one from this project, then drop it into any project.</p>
        </div>
      </header>

      <div className="sa-tabs" role="tablist" aria-label="Sub-assemblies">
        <button type="button" role="tab" aria-selected={tab === 'saved'} onClick={() => setTab('saved')}>
          Saved <span>{saved?.length ?? ''}</span>
        </button>
        <button type="button" role="tab" aria-selected={tab === 'new'} onClick={() => setTab('new')}>
          Save from this project <span>{items.length}</span>
        </button>
      </div>

      {error && <p className="ws-error" role="alert">{error}</p>}
      {notice && (
        <p className="sa-notice" role="status">
          <span>{notice}</span>
          <button type="button" className="ws-iconbtn" aria-label="Dismiss" onClick={() => setNotice('')}>
            <WsIcon name="close" />
          </button>
        </p>
      )}

      {tab === 'saved' ? (
        <Saved
          saved={saved}
          open={open}
          onOpen={setOpen}
          projectName={project.name}
          projectNames={new Map(projects.map((p) => [p.id, p.name]))}
          canEdit={canEdit}
          busy={busy}
          onAdd={add}
          onRemove={remove}
          onNew={() => setTab('new')}
        />
      ) : (
        <SaveNew items={items} projectId={id} canEdit={canEdit} onSaved={created} onError={setError} />
      )}
    </section>
  );
}

interface SavedProps {
  saved: SubAssembly[] | null;
  open: string | null;
  onOpen: (id: string) => void;
  projectName: string;
  projectNames: Map<string, string>;
  canEdit: boolean;
  busy: string;
  onAdd: (s: SubAssembly) => void;
  onRemove: (s: SubAssembly) => void;
  onNew: () => void;
}

/** The saved list on the left, the one picked on the right. */
function Saved({ saved, open, onOpen, projectName, projectNames, canEdit, busy, onAdd, onRemove, onNew }: SavedProps) {
  const [query, setQuery] = useState('');
  const [sure, setSure] = useState(false);
  useEffect(() => setSure(false), [open]);

  if (!saved) return <p className="ws-muted">Loading...</p>;
  if (!saved.length) {
    return (
      <div className="rl-none">
        <p>Nothing saved yet. Pick a few parts of this project that work together and save them as your first sub-assembly.</p>
        <button type="button" className="btn btn-primary ws-sm" onClick={onNew}>
          Save from this project
        </button>
      </div>
    );
  }
  const q = query.trim().toLowerCase();
  const list = saved.filter((s) => !q || `${s.name} ${s.description} ${s.preview.map((p) => `${p.mpn} ${p.designator}`).join(' ')}`.toLowerCase().includes(q));
  const s = saved.find((x) => x.id === open) ?? null;
  const rails = s ? byRail(s.preview) : [];

  return (
    <div className="sa-layout">
      <aside className="sa-side" aria-label="Saved sub-assemblies">
        <input type="search" placeholder="Search by name or part" aria-label="Search sub-assemblies" value={query} onChange={(e) => setQuery(e.target.value)} />
        <ul className="sa-list">
          {list.map((x) => (
            <li key={x.id}>
              <button type="button" className={x.id === open ? 'is-on' : ''} aria-current={x.id === open || undefined} onClick={() => onOpen(x.id)}>
                <strong>{x.name}</strong>
                <small>
                  {plural(x.item_count, 'part')} · {day(x.created_at)}
                </small>
              </button>
            </li>
          ))}
          {!list.length && <li className="ws-muted sa-nomatch">Nothing matches "{query}".</li>}
        </ul>
      </aside>

      {s ? (
        <article className="sa-detail" aria-label={s.name}>
          <header>
            <div>
              <h2>{s.name}</h2>
              {s.description && <p>{s.description}</p>}
              <p className="sa-meta">
                <span>{plural(s.item_count, 'part')}</span>
                <span>{plural(rails.length, 'rail')}</span>
                <span>Saved {day(s.created_at)}</span>
                {s.source_project_id && projectNames.get(s.source_project_id) && <span>From {projectNames.get(s.source_project_id)}</span>}
              </p>
            </div>
            <div className="sa-acts">
              {canEdit && (
                <button type="button" className="btn btn-primary ws-sm" disabled={!!busy} onClick={() => onAdd(s)}>
                  <WsIcon name="plus" />
                  {busy === s.id ? 'Adding...' : `Add to ${projectName}`}
                </button>
              )}
              {sure ? (
                <span className="sa-sure">
                  Delete for good?
                  <button type="button" className="btn ws-sm" onClick={() => setSure(false)}>
                    No
                  </button>
                  <button type="button" className="btn ws-sm ws-btn-danger" onClick={() => onRemove(s)}>
                    Yes, delete
                  </button>
                </span>
              ) : (
                <button type="button" className="btn ws-sm" aria-label={`Delete ${s.name}`} onClick={() => setSure(true)}>
                  Delete
                </button>
              )}
            </div>
          </header>
          <div className="sa-rails">
            {rails.map(([rail, parts]) => (
              <section key={rail} aria-label={railLabel(rail)}>
                <h3>
                  {railLabel(rail)} <span>{parts.length}</span>
                </h3>
                <ul>
                  {parts.map((p, i) => (
                    <li key={i}>
                      <b>{p.designator || '—'}</b>
                      <span className="mono">{p.mpn}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
          {canEdit && <p className="ws-muted sa-foot">Adding places the parts below what is on the board now, wired as they were saved.</p>}
        </article>
      ) : (
        <p className="ws-muted">Pick a sub-assembly on the left.</p>
      )}
    </div>
  );
}

/** Pick parts by rail on the left; name it and save on the right. */
function SaveNew({ items, projectId: id, canEdit, onSaved, onError }: { items: BomItem[]; projectId: string; canEdit: boolean; onSaved: (id: string, name: string) => Promise<void>; onError: (e: string) => void }) {
  const { api } = useSession();
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);

  const q = query.trim().toLowerCase();
  const shown = items.filter((i) => !q || `${i.designator} ${i.component.mpn} ${i.component.name} ${i.rail}`.toLowerCase().includes(q));
  const rails = useMemo(() => byRail(shown), [shown]);
  const picked = items.filter((i) => chosen.has(i.id));

  const set = (ids: string[], on: boolean) =>
    setChosen((old) => {
      const next = new Set(old);
      for (const x of ids) if (on) next.add(x);
      else next.delete(x);
      return next;
    });

  const save = async (e: FormEvent) => {
    e.preventDefault();
    onError('');
    setBusy(true);
    try {
      // The arrangement lives in this browser, so it is read here and sent along with the parts.
      const lanes = layoutBoard(items, read<string[]>(`fs.rails.${id}`, []), read<Record<string, Point>>(`fs.board.${id}`, {}), read<Record<string, RailGeo>>(`fs.railgeo.${id}`, {}));
      const layout = captureLayout(lanes, chosen, read<[string, string][]>(`fs.links.${id}`, []));
      const out = await api.subAssemblies.create(id, { name: name.trim(), description: description.trim() || undefined, item_ids: picked.map((i) => i.id), layout });
      await onSaved(out.sub_assembly_id, name.trim());
    } catch (err) {
      onError(errorText(err));
      setBusy(false);
    }
  };

  if (!items.length) return <div className="rl-none"><p>This project has no parts yet. Add parts on the board first, then come back to save a group of them.</p></div>;

  return (
    <form className="sa-layout is-new" onSubmit={save}>
      <div className="sa-pick">
        <div className="sa-pickbar">
          <input type="search" placeholder="Filter parts" aria-label="Filter parts" value={query} onChange={(e) => setQuery(e.target.value)} />
          <button type="button" className="ws-link" onClick={() => set(shown.map((i) => i.id), true)}>
            Select all{q ? ' shown' : ''}
          </button>
          {chosen.size > 0 && (
            <button type="button" className="ws-link" onClick={() => setChosen(new Set())}>
              Clear
            </button>
          )}
        </div>
        {rails.map(([rail, parts]) => {
          const on = parts.filter((p) => chosen.has(p.id)).length;
          return (
            <fieldset key={rail} className="sa-rail">
              <legend>
                <label className="sa-check">
                  <input
                    type="checkbox"
                    checked={on === parts.length}
                    ref={(el) => {
                      if (el) el.indeterminate = on > 0 && on < parts.length;
                    }}
                    onChange={(e) => set(parts.map((p) => p.id), e.target.checked)}
                  />
                  {railLabel(rail)}
                </label>
                <span>
                  {on}/{parts.length}
                </span>
              </legend>
              <ul>
                {parts.map((i) => (
                  <li key={i.id}>
                    <label className={`sa-check${chosen.has(i.id) ? ' is-on' : ''}`}>
                      <input type="checkbox" checked={chosen.has(i.id)} onChange={(e) => set([i.id], e.target.checked)} />
                      <b>{i.designator || '—'}</b>
                      <span className="mono">{i.component.mpn}</span>
                      <small>{i.component.name}</small>
                    </label>
                  </li>
                ))}
              </ul>
            </fieldset>
          );
        })}
        {!rails.length && <p className="ws-muted">No part matches "{query}".</p>}
      </div>

      <aside className="sa-summary" aria-label="New sub-assembly">
        <h2>New sub-assembly</h2>
        <label>
          Name
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. 5V buck stage" maxLength={120} />
        </label>
        <label>
          Description <small>(optional)</small>
          <input value={description} onChange={(e) => setDescription(e.target.value)} maxLength={500} />
        </label>
        <div className="sa-chosen">
          <span>{picked.length ? `${plural(picked.length, 'part')} selected` : 'No parts selected yet'}</span>
          {picked.length > 0 && (
            <ul>
              {picked.map((i) => (
                <li key={i.id}>
                  <button type="button" onClick={() => set([i.id], false)} aria-label={`Leave out ${i.designator || i.component.mpn}`} title="Leave out">
                    {i.designator || i.component.mpn} <span aria-hidden="true">×</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <button type="submit" className="btn btn-primary ws-sm" disabled={!canEdit || !picked.length || !name.trim() || busy}>
          {busy ? 'Saving...' : picked.length ? `Save ${plural(picked.length, 'part')}` : 'Save'}
        </button>
        {!canEdit && <p className="ws-muted">You can only view this project.</p>}
        {canEdit && <p className="ws-muted">Rails and wires between the picked parts are saved too.</p>}
      </aside>
    </form>
  );
}
