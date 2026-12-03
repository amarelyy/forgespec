import { FormEvent, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import type { BomItem, SubAssembly } from '../index';
import { errorText, useSession } from './context';
import { layoutBoard, Point, RailGeo } from './layout';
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

/** Saved groups of parts: keep one from this project, or copy one into it with its wiring. */
export function SubAssemblies() {
  const project = useProject()!;
  const id = project.id;
  const canEdit = project.role !== 'viewer';
  const { api } = useSession();
  const { path } = useProjects();
  const navigate = useNavigate();
  const [saved, setSaved] = useState<SubAssembly[] | null>(null);
  const [items, setItems] = useState<BomItem[]>([]);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState('');

  const load = () => api.subAssemblies.list().then(setSaved, (e) => setError(errorText(e)));
  useEffect(() => {
    void load();
    api.bom.list(id).then((r) => setItems(r.items), (e) => setError(errorText(e)));
  }, [api, id]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = (itemId: string) =>
    setChosen((s) => {
      const next = new Set(s);
      next.has(itemId) ? next.delete(itemId) : next.add(itemId);
      return next;
    });
  const allOn = items.length > 0 && chosen.size === items.length;
  const byRail = useMemo(() => [...new Set(items.map((i) => i.rail))], [items]);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy('save');
    try {
      // The arrangement lives in this browser, so it is read here and sent along with the parts.
      const lanes = layoutBoard(items, read<string[]>(`fs.rails.${id}`, []), read<Record<string, Point>>(`fs.board.${id}`, {}), read<Record<string, RailGeo>>(`fs.railgeo.${id}`, {}));
      const layout = captureLayout(lanes, chosen, read<[string, string][]>(`fs.links.${id}`, []));
      await api.subAssemblies.create(id, { name: name.trim(), description: description.trim() || undefined, item_ids: items.filter((i) => chosen.has(i.id)).map((i) => i.id), layout });
      setNotice(`Saved "${name.trim()}".`);
      setName('');
      setDescription('');
      setChosen(new Set());
      await load();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy('');
    }
  };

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
    try {
      await api.subAssemblies.remove(s.id);
      setSaved((xs) => xs?.filter((x) => x.id !== s.id) ?? null);
    } catch (err) {
      setError(errorText(err));
    }
  };

  return (
    <section className="ws-page sa-page">
      <h1>Sub-assemblies</h1>
      <p className="ws-muted">Save a group of parts with its rails and wires, then add it to any of your projects.</p>
      {error && <p className="ws-error" role="alert">{error}</p>}
      {notice && <p className="ws-muted" role="status">{notice}</p>}

      <h2 className="sa-h">Saved</h2>
      {!saved && !error && <p className="ws-muted">Loading...</p>}
      {saved?.length === 0 && <p className="ws-muted">Nothing saved yet. Pick parts below to save your first one.</p>}
      <ul className="sa-cards">
        {saved?.map((s) => (
          <li key={s.id} className="sa-card">
            <strong>{s.name}</strong>
            <span className="ws-muted">{s.description || `${s.item_count} ${s.item_count === 1 ? 'part' : 'parts'}`}</span>
            <ul className="sa-prev" aria-label={`Parts in ${s.name}`}>
              {s.preview.slice(0, 6).map((p, i) => (
                <li key={i}>
                  <b>{p.designator || '·'}</b> {p.mpn}
                  {p.rail && <i> {p.rail}</i>}
                </li>
              ))}
              {s.preview.length > 6 && <li>+{s.preview.length - 6} more</li>}
            </ul>
            <span className="sa-acts">
              {canEdit && (
                <button type="button" className="btn btn-primary ws-sm" disabled={!!busy} onClick={() => add(s)}>
                  {busy === s.id ? 'Adding...' : 'Add to this project'}
                </button>
              )}
              <button type="button" className="btn ws-sm" aria-label={`Delete ${s.name}`} onClick={() => remove(s)}>
                Delete
              </button>
            </span>
          </li>
        ))}
      </ul>

      <h2 className="sa-h">Save from this project</h2>
      {items.length === 0 ? (
        <p className="ws-muted">This project has no parts yet.</p>
      ) : (
        <form className="ws-form sa-form" onSubmit={save}>
          <label className="sa-all">
            <input type="checkbox" checked={allOn} onChange={() => setChosen(allOn ? new Set() : new Set(items.map((i) => i.id)))} /> Select all ({items.length})
          </label>
          {byRail.map((rail) => (
            <fieldset key={rail} className="sa-rail">
              <legend>{rail || 'Default rail'}</legend>
              {items.filter((i) => i.rail === rail).map((i) => (
                <label key={i.id} className="sa-part">
                  <input type="checkbox" checked={chosen.has(i.id)} onChange={() => toggle(i.id)} />
                  <b>{i.designator || '·'}</b> {i.component.mpn}
                </label>
              ))}
            </fieldset>
          ))}
          <label>
            Name
            <input value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label>
            Description
            <input value={description} onChange={(e) => setDescription(e.target.value)} />
          </label>
          <button type="submit" className="btn btn-primary ws-sm" disabled={!canEdit || !chosen.size || !name.trim() || busy === 'save'}>
            {busy === 'save' ? 'Saving...' : `Save ${chosen.size || ''} ${chosen.size === 1 ? 'part' : 'parts'}`.replace('  ', ' ')}
          </button>
        </form>
      )}
    </section>
  );
}
