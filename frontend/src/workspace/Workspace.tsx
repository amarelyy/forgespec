import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent, RefObject } from 'react';
import { createPortal } from 'react-dom';
import { Link, useOutletContext, useSearchParams } from 'react-router';
import type { BomItem, BomTotals, Component, Project } from '../index';
import { AddPart } from './AddPart';
import { BoardCanvas, Shift, typing } from './BoardCanvas';
import { BomTable } from './BomTable';
import { PcbPanel, RailPanel, SilkPanel } from './BoardPanels';
import { errorText, money, useSession } from './context';
import { WsIcon } from './icons';
import { issueText, layoutBoard, nextDesignator, Point, RailGeo, railNames } from './layout';
import { Modal } from './Modal';
import { PartPanel } from './PartPanel';
import { useProject } from './projects';
import type { ShellContext } from './Shell';
import { useStored } from './useStored';
import { fitBoard, isPcb, isSilk, newPcbId, newSilkId, Pcb, Silk } from './pcb';
import { addLink, jointAt, LinkPair, newJointId, removeJoint, tapLink } from './wiring';

/** Below this share of the board one side is too thin to use: letting go there shows only the other side. */
const SNAP = 0.12;
const snapShare = (v: number) => (v < SNAP ? 0 : v > 1 - SNAP ? 1 : v);
const narrowScreen = () => window.matchMedia('(max-width: 760px)').matches;

export function Workspace() {
  const id = useProject()!.id; // only rendered under ProjectGate, which has already found the project
  const { api } = useSession();
  const { actions } = useOutletContext<ShellContext>();
  const [project, setProject] = useState<Project | null>(null);
  const [bom, setBom] = useState<{ items: BomItem[]; totals: BomTotals } | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [selected, setSelectedRaw] = useState<string | null>(null);
  const setSelected = (v: string | null) => {
    setSelectedRaw(v);
    if (v) setPickedRaw(null);
  };
  const setPicked = (v: string | null) => {
    setPickedRaw(v);
    if (v) setSelectedRaw(null);
  };
  const [dialog, setDialog] = useState<'add' | 'rail' | 'commit' | 'keys' | null>(null);
  // The last thing a shortcut did that can be taken back, shown with an Undo button.
  const [undo, setUndo] = useState<{ text: string; run: () => Promise<unknown> | void } | null>(null);
  // How much of the board the parts list takes: 0 is canvas only, 1 is list only, anything between shows both.
  const [share, setShare] = useStored<number>('fs.listshare', narrowScreen() ? 1 : 0);
  // Board arrangement is a personal preference, kept in this browser. Rails with parts live on the server.
  const [positions, setPositions] = useStored<Record<string, Point>>(`fs.board.${id}`, {});
  const [extraRails, setExtraRails] = useStored<string[]>(`fs.rails.${id}`, []);
  // Where each rail sits and how long it is, once it has been moved or stretched.
  const [railGeo, setRailGeo] = useStored<Record<string, RailGeo>>(`fs.railgeo.${id}`, {});
  // Wires drawn straight between two parts, so parts can be chained into a circuit. Also kept in this browser.
  const [links, setLinks] = useStored<LinkPair[]>(`fs.links.${id}`, []);
  // Dots where wires meet, so one wire can be joined onto another.
  const [joints, setJoints] = useStored<Record<string, Point>>(`fs.joints.${id}`, {});
  // Quarter turns of each part (Ctrl+R), kept in this browser like the rest of the arrangement.
  const [rotations, setRotations] = useStored<Record<string, number>>(`fs.rot.${id}`, {});
  // How far each wire was pushed from its automatic route (by wire id).
  const [shifts, setShifts] = useStored<Record<string, Shift>>(`fs.wireshift.${id}`, {});
  // Boards drawn under the parts, text on the canvas, and rail colours: all part of the arrangement, kept here.
  const [pcbs, setPcbs] = useStored<Pcb[]>(`fs.pcb.${id}`, []);
  const [silks, setSilks] = useStored<Silk[]>(`fs.silk.${id}`, []);
  const [railColors, setRailColors] = useStored<Record<string, string>>(`fs.railcolor.${id}`, {});
  // The rail, board or text whose settings are open on the right: 'rail:<name>', a board id or a text id.
  const [picked, setPickedRaw] = useState<string | null>(null);
  const [layoutRun, setLayoutRun] = useState(0);
  const stage = useRef<HTMLDivElement>(null);
  // The Compatibility report links here with ?part=<id>: open that part once the list has loaded.
  const [query] = useSearchParams();
  const opened = useRef('');
  useEffect(() => {
    const want = query.get('part');
    if (want && opened.current !== want && bom?.items.some((i) => i.id === want)) {
      opened.current = want;
      setSelected(want);
    }
  }, [query, bom]);

  const load = useCallback(() => api.bom.list(id).then(setBom), [api, id]);

  useEffect(() => {
    setBom(null);
    setError('');
    setSelected(null);
    Promise.all([api.projects.get(id).then(setProject), load()]).catch((e) => setError(errorText(e)));
  }, [api, id, load]);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(''), 6000);
    return () => clearTimeout(t);
  }, [notice]);
  useEffect(() => {
    if (!undo) return;
    const t = setTimeout(() => setUndo(null), 8000);
    return () => clearTimeout(t);
  }, [undo]);

  const items = bom?.items ?? [];
  const lanes = useMemo(() => layoutBoard(bom?.items ?? [], extraRails, positions, railGeo), [bom, extraRails, positions, railGeo]);
  const rails = railNames(items, [...extraRails, '']);
  const known = new Set([...items.map((i) => i.id), ...Object.keys(joints)]);
  const liveLinks = links.filter(([a, b]) => known.has(a) && known.has(b)); // a removed part takes its wires with it
  const item = items.find((i) => i.id === selected) ?? null;
  const canEdit = !!project && project.role !== 'viewer';
  const problems = items.filter((i) => i.compatibility.status !== 'ok');
  const errors = problems.filter((i) => i.compatibility.status === 'error').length;

  /** Run a change, then re-read the BOM: one edit can change the check status of other parts. */
  const change = async (work: () => Promise<unknown>) => {
    setNotice('');
    try {
      await work();
      await load();
    } catch (e) {
      setNotice(errorText(e));
    }
  };
  /** Move a part to another rail (the rail picker in the details panel). */
  const wire = (itemId: string, rail: string) => {
    const it = items.find((i) => i.id === itemId);
    if (!it || it.rail === rail) return;
    // Forget the dragged spot so the part moves under its new rail.
    setPositions(({ [itemId]: _gone, ...rest }) => rest);
    change(() => api.bom.update(id, itemId, { rail, extra_rails: (it.extra_rails ?? []).filter((r) => r !== rail) }));
  };
  /** Drag from a part to a rail: the part stays where it is and is wired to that rail as well. */
  const joinRail = (itemId: string, rail: string) => {
    const it = items.find((i) => i.id === itemId);
    if (!it || it.rail === rail || (it.extra_rails ?? []).includes(rail)) return;
    change(() => api.bom.update(id, itemId, { extra_rails: [...(it.extra_rails ?? []), rail] }));
  };
  const leaveRail = (itemId: string, rail: string) => {
    const it = items.find((i) => i.id === itemId);
    if (it) change(() => api.bom.update(id, itemId, { extra_rails: (it.extra_rails ?? []).filter((r) => r !== rail) }));
  };
  const geoOf = (rail: string): RailGeo => {
    const lane = lanes.find((l) => l.rail === rail);
    return railGeo[rail] ?? { x: lane?.x ?? 0, y: lane?.y ?? 0, width: lane?.width ?? 0 };
  };
  const moveRail = (rail: string, p: Point, parts: Record<string, Point>) => {
    setRailGeo((old) => ({ ...old, [rail]: { ...(old[rail] ?? geoOf(rail)), x: p.x, y: p.y } }));
    setPositions((old) => ({ ...old, ...parts }));
  };
  const resizeRail = (rail: string, x: number, width: number) => setRailGeo((old) => ({ ...old, [rail]: { ...(old[rail] ?? geoOf(rail)), x, width } }));

  // ---- Rail settings ----
  const rekey = <T,>(old: Record<string, T>, from: string, to: string) => {
    if (!(from in old)) return old;
    const { [from]: v, ...rest } = old;
    return { ...rest, [to]: v! };
  };
  const renameRail = async (from: string, to: string): Promise<string | void> => {
    if (!to) return 'Give the rail a name.';
    if (to !== from && rails.includes(to)) return `There is already a rail called ${to}.`;
    const mains = items.filter((i) => i.rail === from);
    const extras = items.filter((i) => (i.extra_rails ?? []).includes(from));
    await change(async () => {
      if (mains.length) await api.bom.bulkUpdate(id, mains.map((i) => i.id), { rail: to });
      for (const i of extras) await api.bom.update(id, i.id, { extra_rails: i.extra_rails.map((r) => (r === from ? to : r)) });
    });
    setExtraRails((old) => [...new Set([...old.filter((r) => r !== from), to])]);
    setRailGeo((old) => rekey(old, from, to));
    setRailColors((old) => rekey(old, from, to));
    setPicked(`rail:${to}`);
  };
  const deleteRail = async (rail: string) => {
    const extras = items.filter((i) => (i.extra_rails ?? []).includes(rail));
    if (extras.length) await change(async () => {
      for (const i of extras) await api.bom.update(id, i.id, { extra_rails: i.extra_rails.filter((r) => r !== rail) });
    });
    setExtraRails((old) => old.filter((r) => r !== rail));
    setRailGeo(({ [rail]: _g, ...rest }) => rest);
    setRailColors(({ [rail]: _c, ...rest }) => rest);
    setPicked(null);
  };
  const moveAll = (from: string, to: string) => {
    const mains = items.filter((i) => i.rail === from);
    if (!mains.length) return;
    setPositions((old) => Object.fromEntries(Object.entries(old).filter(([k]) => !mains.some((m) => m.id === k))));
    void change(() => api.bom.bulkUpdate(id, mains.map((i) => i.id), { rail: to }));
  };

  // ---- Boards and text ----
  const everyExtra = () => [...Object.values(joints), ...silks.map((t) => ({ x: t.x, y: t.y }))];
  const addBoard = () => {
    const box = pcbs.length ? { ...fitBoard(lanes, everyExtra()), x: fitBoard(lanes, everyExtra()).x + 40, y: fitBoard(lanes, everyExtra()).y + 40 } : fitBoard(lanes, everyExtra());
    const b: Pcb = { id: newPcbId(), ...box, name: pcbs.length ? `Board ${pcbs.length + 1}` : 'Main board', color: 'green' };
    setPcbs((old) => [...old, b]);
    setPicked(b.id);
  };
  const changePcb = (pid: string, patch: Partial<Pcb>) => setPcbs((old) => old.map((b) => (b.id === pid ? { ...b, ...patch } : b)));
  const addText = (on?: Pcb) => {
    const b = on ?? pcbs[0];
    const at = b ? { x: b.x + 20, y: b.y + b.h - 50 } : { x: (lanes[0]?.x ?? 0), y: (lanes[0]?.y ?? 0) - 80 };
    const t: Silk = { id: newSilkId(), ...at, text: b ? project?.name ?? 'Label' : 'Note', size: 20, tone: b ? 'silk' : 'ink' };
    setSilks((old) => [...old, t]);
    setPicked(t.id);
  };
  const changeSilk = (tid: string, patch: Partial<Silk>) => setSilks((old) => old.map((t) => (t.id === tid ? { ...t, ...patch } : t)));
  const removePicked = () => {
    if (!picked) return;
    if (isPcb(picked)) setPcbs((old) => old.filter((b) => b.id !== picked));
    else if (isSilk(picked)) setSilks((old) => old.filter((t) => t.id !== picked));
    setPicked(null);
  };
  /** A board was dragged: it and everything on it moved. */
  const groupMove = (moves: Record<string, Point>) => {
    const ids = Object.keys(moves);
    const of = (test: (k: string) => boolean) => ids.filter(test);
    const parts = of((k) => !k.startsWith('rail:') && !isPcb(k) && !isSilk(k) && !k.startsWith('j-'));
    if (parts.length) setPositions((old) => ({ ...old, ...Object.fromEntries(parts.map((k) => [k, moves[k]!])) }));
    const js = of((k) => k.startsWith('j-'));
    if (js.length) setJoints((old) => ({ ...old, ...Object.fromEntries(js.map((k) => [k, moves[k]!])) }));
    const rs = of((k) => k.startsWith('rail:'));
    if (rs.length) setRailGeo((old) => ({ ...old, ...Object.fromEntries(rs.map((k) => { const r = k.slice(5); return [r, { ...(old[r] ?? geoOf(r)), x: moves[k]!.x, y: moves[k]!.y }]; })) }));
    const bs = of(isPcb);
    if (bs.length) setPcbs((old) => old.map((b) => (moves[b.id] ? { ...b, ...moves[b.id]! } : b)));
    const ts = of(isSilk);
    if (ts.length) setSilks((old) => old.map((t) => (moves[t.id] ? { ...t, ...moves[t.id]! } : t)));
  };

  const link = (a: string, b: string) => setLinks((old) => addLink(old, a, b));
  const tap = (from: string, a: string, b: string, at: Point) => {
    const j = newJointId();
    setJoints((old) => ({ ...old, [j]: jointAt(at) }));
    setLinks((old) => tapLink(old, a, b, from, j));
  };
  const drop = (from: string, at: Point) => {
    const j = newJointId();
    setJoints((old) => ({ ...old, [j]: jointAt(at) }));
    setLinks((old) => addLink(old, from, j));
  };
  const removeJointAt = (j: string) => {
    setLinks((old) => removeJoint(old, j));
    setJoints(({ [j]: _gone, ...rest }) => rest);
  };
  const unlink = (a: string, b: string) => setLinks((old) => old.filter(([x, y]) => !((x === a && y === b) || (x === b && y === a))));

  const add = async (c: Component, rail: string) => {
    const res = await api.bom.add(id, { component_id: c.id, rail, designator: nextDesignator(items) });
    await load();
    setSelected(res.item.id);
    setDialog(null);
  };

  const view = share === 0 ? 'canvas' : share === 1 ? 'list' : 'split';
  const pickedThing = !picked
    ? null
    : picked.startsWith('rail:') && rails.includes(picked.slice(5))
      ? { kind: 'rail' as const, rail: picked.slice(5) }
      : pcbs.find((b) => b.id === picked)
        ? { kind: 'pcb' as const, pcb: pcbs.find((b) => b.id === picked)! }
        : silks.find((t) => t.id === picked)
          ? { kind: 'silk' as const, silk: silks.find((t) => t.id === picked)! }
          : null;

  const label = (it: BomItem) => it.designator || it.component.mpn;
  const placeOf = (itemId: string) => lanes.flatMap((l) => l.parts).find((p) => p.item.id === itemId)?.position;

  /** Take a part off the board. It is only marked removed, so Undo brings it back with its wires. */
  const removePart = (it: BomItem) => {
    setSelected(null);
    setUndo({ text: `Deleted ${label(it)}`, run: () => change(() => api.bom.update(id, it.id, { status: 'active' })).then(() => setSelected(it.id)) });
    void change(() => api.bom.remove(id, it.id));
  };
  /** A new line for the same component, next to the original (or wherever `at` says). */
  const duplicate = async (src: Pick<BomItem, 'component_id' | 'rail' | 'extra_rails' | 'quantity' | 'unit_price_override' | 'notes'>, at?: Point, rot = 0) => {
    setNotice('');
    try {
      const res = await api.bom.add(id, {
        component_id: src.component_id,
        rail: src.rail,
        extra_rails: src.extra_rails,
        quantity: src.quantity,
        unit_price: src.unit_price_override ?? undefined,
        notes: src.notes || undefined,
        designator: nextDesignator(items),
      });
      if (at) setPositions((old) => ({ ...old, [res.item.id]: at }));
      if (rot) setRotations((old) => ({ ...old, [res.item.id]: rot }));
      await load();
      setSelected(res.item.id);
      setUndo({ text: `Added ${res.item.designator || 'a copy'}`, run: () => change(() => api.bom.remove(id, res.item.id, { hard: true })).then(() => setSelected(null)) });
    } catch (e) {
      setNotice(errorText(e));
    }
  };
  const rotate = (itemId: string, by: number) => setRotations((old) => ({ ...old, [itemId]: (((old[itemId] ?? 0) + by) % 360 + 360) % 360 }));
  const nudge = (itemId: string, dx: number, dy: number) => {
    const p = placeOf(itemId);
    if (p) setPositions((old) => ({ ...old, [itemId]: { x: p.x + dx, y: p.y + dy } }));
  };

  // Board shortcuts. They stay quiet while a field has focus or a dialog is open.
  const keys = useRef<(e: KeyboardEvent) => void>(() => undefined);
  keys.current = (e) => {
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    const it = item;
    const stop = () => e.preventDefault();
    if (e.key === '?' || (e.shiftKey && e.key === '/')) return stop(), setDialog('keys');
    if (e.key === 'Escape') return setSelected(null), setPicked(null);
    if ((e.key === 'Delete' || e.key === 'Backspace') && picked && (isPcb(picked) || isSilk(picked))) return stop(), removePicked();
    if (mod && k === 'z' && undo) {
      stop();
      const u = undo;
      setUndo(null);
      return void u.run();
    }
    if (mod && k === 's' && canEdit) return stop(), setDialog('commit');
    if (!mod && !e.altKey && k === 'a' && canEdit) return stop(), setDialog('add');
    if (!mod && !e.altKey && e.key === '1') return setShare(0);
    if (!mod && !e.altKey && e.key === '2') return setShare(1);
    if (mod && k === 'v' && canEdit) {
      const clip = readClip();
      if (!clip) return;
      stop();
      const p = it ? placeOf(it.id) : undefined;
      return void duplicate(clip, p ? { x: p.x + 40, y: p.y + 40 } : undefined, clip.rot);
    }
    if (!it) return;
    if (mod && k === 'c') {
      writeClip({ component_id: it.component_id, rail: it.rail, extra_rails: it.extra_rails, quantity: it.quantity, unit_price_override: it.unit_price_override, notes: it.notes, rot: rotations[it.id] ?? 0 });
      return setNotice(`Copied ${label(it)}. Press Ctrl+V to paste it, here or in another project.`);
    }
    if (!canEdit) return;
    if (e.key === 'Delete' || e.key === 'Backspace') return stop(), removePart(it);
    if (mod && k === 'd') {
      stop();
      const p = placeOf(it.id);
      return void duplicate(it, p ? { x: p.x + 40, y: p.y + 40 } : undefined, rotations[it.id] ?? 0);
    }
    if (mod && k === 'r') return stop(), rotate(it.id, e.shiftKey ? -90 : 90);
    const step = e.shiftKey ? 50 : 10;
    const arrow = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (arrow && share < 1) return stop(), nudge(it.id, arrow[0]!, arrow[1]!);
  };
  useEffect(() => {
    const on = (e: KeyboardEvent) => !typing(e) && keys.current(e);
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, []);

  if (error) {
    return (
      <section className="ws-page">
        <p className="ws-error" role="alert">{error}</p>
        <Link className="btn ws-sm" to="/dashboard">Back to projects</Link>
      </section>
    );
  }
  if (!project || !bom) return <p className="ws-wait">Loading board...</p>;

  return (
    <div className={`ws-board${item || pickedThing ? ' has-panel' : ''}`}>
      {actions &&
        createPortal(
          <>
            <span className="ws-role">{project.role}</span>
            {project.role === 'admin' && (
              <Link className="btn ws-sm ws-invite" to="../team" relative="path" title="Bring a teammate into this project">
                <WsIcon name="team" />
                Invite
              </Link>
            )}
            {canEdit && (
              <button type="button" className="btn btn-primary ws-sm" onClick={() => setDialog('commit')}>
                Commit
              </button>
            )}
          </>,
          actions,
        )}

      <div className={`ws-stage view-${view}`} ref={stage}>
        {share > 0 && (
          <div className="ws-pane" style={share < 1 ? { flexBasis: `${share * 100}%` } : undefined}>
            <BomTable items={items} selected={selected} onSelect={setSelected} />
          </div>
        )}
        <Splitter share={share} stage={stage} onChange={setShare} />
        {share < 1 && (
          <div className="ws-canvas">
            <BoardCanvas
              key={`${id}-${layoutRun}`}
              lanes={lanes}
              selected={selected}
              canEdit={canEdit}
              onSelect={setSelected}
              links={liveLinks}
              joints={joints}
              rotations={rotations}
              onTap={tap}
              onDrop={drop}
              onJointMove={(j, p) => setJoints((old) => ({ ...old, [j]: p }))}
              onJointRemove={removeJointAt}
              onWire={joinRail}
              onUnwire={leaveRail}
              onLink={link}
              onUnlink={unlink}
              onMove={(itemId, p) => setPositions((old) => ({ ...old, [itemId]: p }))}
              onRailMove={moveRail}
              onRailResize={resizeRail}
              shifts={shifts}
              onShift={(wire, dx, dy) => setShifts((old) => ({ ...old, [wire]: { dx, dy } }))}
              pcbs={pcbs}
              silks={silks}
              railColors={railColors}
              picked={picked}
              onPick={setPicked}
              onPcbResize={(pid, box) => changePcb(pid, box)}
              onGroupMove={groupMove}
            />
            {!lanes.length && <p className="ws-empty">The board is empty. Add a part to start.</p>}
          </div>
        )}
        <div className="ws-tools">
          {canEdit && (
            <>
              <button type="button" className="btn btn-primary ws-sm" onClick={() => setDialog('add')}>
                <WsIcon name="plus" />
                Add part
              </button>
              <button type="button" className="btn ws-sm" onClick={() => setDialog('rail')}>
                Add rail
              </button>
            </>
          )}
          {share < 1 && (
            <>
              <button type="button" className="btn ws-sm" onClick={addBoard} title="Put a circuit board under the parts">
                Add board
              </button>
              <button type="button" className="btn ws-sm" onClick={() => addText()} title="Add text, on a board or beside it">
                Add text
              </button>
            </>
          )}
          {share < 1 && (
            <button type="button" className="btn btn-primary ws-sm" onClick={() => (setPositions({}), setRailGeo({}), setShifts({}), setLayoutRun((n) => n + 1))}>
              Auto-layout
            </button>
          )}
          {/* Right end of the row: the view switch, then the shortcuts. */}
          <div className="ws-switch ws-tools-end" role="group" aria-label="View">
            <button type="button" aria-pressed={share === 0} onClick={() => setShare(0)} title="Show the board only">
              Canvas
            </button>
            <button type="button" aria-pressed={share === 1} onClick={() => setShare(1)} title="Show the parts list only">
              List
            </button>
          </div>
          <button type="button" className="btn ws-sm ws-keysbtn" onClick={() => setDialog('keys')} title="Keyboard shortcuts (?)" aria-label="Keyboard shortcuts">
            <kbd>?</kbd>
          </button>
        </div>
        {notice && !undo && <p className="ws-toast" role="status">{notice}</p>}
        {undo && (
          <p className="ws-toast" role="status">
            {undo.text}.{' '}
            <button type="button" className="ws-link ws-toast-undo" onClick={() => (setUndo(null), void undo.run())}>
              Undo
            </button>
            <span className="ws-toast-key"> Ctrl+Z</span>
          </p>
        )}
      </div>

      {item && (
        <aside className="ws-panel is-part" aria-label="Details">
          <PartPanel
            key={`${item.id}-${item.updated_at}-${JSON.stringify(item.specs)}`}
            item={item}
            rails={rails}
            canEdit={canEdit}
            onClose={() => setSelected(null)}
            onPatch={(patch) => (patch.rail !== undefined ? wire(item.id, patch.rail) : change(() => api.bom.update(id, item.id, patch)))}
            onOverride={(key, value, unit) => change(() => api.bom.overrideSpec(id, item.id, key, value, unit))}
            onReset={(key) => change(() => api.bom.clearOverride(id, item.id, key))}
            onRemove={() => removePart(item)}
          />
        </aside>
      )}

      {!item && pickedThing && (
        <aside className="ws-panel is-part" aria-label="Settings">
          {pickedThing.kind === 'rail' && (
            <RailPanel
              key={pickedThing.rail}
              rail={pickedThing.rail}
              rails={rails}
              items={items}
              geo={geoOf(pickedThing.rail)}
              color={railColors[pickedThing.rail] ?? ''}
              canEdit={canEdit}
              onClose={() => setPicked(null)}
              onRename={(to) => renameRail(pickedThing.rail, to)}
              onColor={(c) => setRailColors((old) => ({ ...old, [pickedThing.rail]: c }))}
              onLength={(w) => resizeRail(pickedThing.rail, geoOf(pickedThing.rail).x, w)}
              onOpenPart={setSelected}
              onMoveHere={(itemId) => wire(itemId, pickedThing.rail)}
              onConnect={(itemId) => joinRail(itemId, pickedThing.rail)}
              onUnplug={(itemId) => leaveRail(itemId, pickedThing.rail)}
              onMoveAll={(to) => moveAll(pickedThing.rail, to)}
              onDelete={() => void deleteRail(pickedThing.rail)}
            />
          )}
          {pickedThing.kind === 'pcb' && (
            <PcbPanel
              pcb={pickedThing.pcb}
              onClose={() => setPicked(null)}
              onChange={(patch) => changePcb(pickedThing.pcb.id, patch)}
              onFit={() => changePcb(pickedThing.pcb.id, fitBoard(lanes, everyExtra()))}
              onAddText={() => addText(pickedThing.pcb)}
              onDelete={removePicked}
            />
          )}
          {pickedThing.kind === 'silk' && <SilkPanel key={pickedThing.silk.id} silk={pickedThing.silk} onClose={() => setPicked(null)} onChange={(patch) => changeSilk(pickedThing.silk.id, patch)} onDelete={removePicked} />}
        </aside>
      )}

      <footer className="ws-status">
        <span className={errors ? 'is-error' : ''}>{errors} parts with errors</span>
        <span className={problems.length - errors ? 'is-warning' : ''}>{problems.length - errors} with warnings</span>
        <span>{bom.totals.component_count} parts</span>
        <span>
          Total {money(bom.totals.estimated_cost)}
          {bom.totals.unpriced_items > 0 && ` (${bom.totals.unpriced_items} without price)`}
        </span>
      </footer>

      {dialog === 'keys' && <Shortcuts onClose={() => setDialog(null)} />}
      {dialog === 'add' && <AddPart rails={rails} onClose={() => setDialog(null)} onAdd={add} />}
      {dialog === 'rail' && (
        <NameDialog
          title="Add rail"
          label="Rail name, e.g. 5V or 3V3"
          button="Add rail"
          required
          onClose={() => setDialog(null)}
          onSubmit={async (name) => setExtraRails((old) => [...new Set([...old, name])])}
        />
      )}
      {dialog === 'commit' && (
        <NameDialog
          title="Commit version"
          label="What changed? (optional)"
          button="Commit"
          onClose={() => setDialog(null)}
          onSubmit={async (summary) => {
            const v = await api.versions.commit(id, summary || undefined);
            setNotice(`Saved version ${v.number}: ${v.summary}`);
          }}
        />
      )}
    </div>
  );
}

interface NameDialogProps {
  title: string;
  label: string;
  button: string;
  required?: boolean;
  onClose: () => void;
  onSubmit: (value: string) => Promise<void>;
}

function NameDialog({ title, label, button, required, onClose, onSubmit }: NameDialogProps) {
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await onSubmit(value.trim());
      onClose();
    } catch (err) {
      setError(errorText(err));
    }
  };
  return (
    <Modal title={title} onClose={onClose}>
      <form className="ws-form" onSubmit={submit}>
        {/* The hint sits inside the box, in grey, and leaves as soon as typing starts. */}
        <input aria-label={label} placeholder={label} value={value} onChange={(e) => setValue(e.target.value)} maxLength={required ? 40 : 200} autoFocus />

        {error && <p className="ws-error" role="alert">{error}</p>}
        <button type="submit" className="btn btn-primary ws-sm" disabled={required && !value.trim()}>
          {button}
        </button>
      </form>
    </Modal>
  );
}

/**
 * The bar between the parts list and the canvas. Drag it to share the space; let go near either edge and that side
 * takes the whole board, as if Canvas or List had been picked. From there, drag the bar back out to see both again.
 */
function Splitter({ share, stage, onChange }: { share: number; stage: RefObject<HTMLDivElement | null>; onChange: (v: number) => void }) {
  const [live, setLive] = useState<number | null>(null);
  const shown = live ?? share;

  const down = (e: ReactPointerEvent<HTMLDivElement>) => {
    const box = stage.current?.getBoundingClientRect();
    if (!box || e.button !== 0) return;
    e.preventDefault();
    const bar = e.currentTarget;
    bar.setPointerCapture(e.pointerId);
    const tall = narrowScreen(); // phones stack the list over the canvas
    const at = (ev: PointerEvent) => Math.min(1, Math.max(0, tall ? (ev.clientY - box.top) / box.height : (ev.clientX - box.left) / box.width));
    let last = share;
    const move = (ev: PointerEvent) => setLive((last = at(ev)));
    const up = () => {
      bar.removeEventListener('pointermove', move);
      bar.removeEventListener('pointerup', up);
      bar.removeEventListener('pointercancel', up);
      setLive(null);
      onChange(snapShare(last));
    };
    bar.addEventListener('pointermove', move);
    bar.addEventListener('pointerup', up);
    bar.addEventListener('pointercancel', up);
  };
  const key = (e: ReactKeyboardEvent) => {
    const step = { ArrowLeft: -0.05, ArrowUp: -0.05, ArrowRight: 0.05, ArrowDown: 0.05 }[e.key];
    if (e.key === 'Home') onChange(0);
    else if (e.key === 'End') onChange(1);
    else if (step) onChange(snapShare(Math.min(1, Math.max(0, (share === 0 ? SNAP : share === 1 ? 1 - SNAP : share) + step))));
    else return;
    e.preventDefault();
  };

  return (
    <div
      className={`ws-split${live !== null ? ' is-dragging' : ''}${shown === 0 ? ' at-start' : shown === 1 ? ' at-end' : ''}`}
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize the parts list and the canvas"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(shown * 100)}
      tabIndex={0}
      title="Drag to resize. Drag to an edge for canvas or list only. Double-click to split evenly."
      onPointerDown={down}
      onKeyDown={key}
      onDoubleClick={() => onChange(share > 0 && share < 1 ? 0 : 0.4)}
    >
      <span aria-hidden="true" />
      {live !== null && (
        <i className="ws-split-ghost" style={{ ['--at' as string]: `${shown * 100}%` }} aria-hidden="true">
          <b>{shown < SNAP ? 'Canvas only' : shown > 1 - SNAP ? 'List only' : `List ${Math.round(shown * 100)}%`}</b>
        </i>
      )}
    </div>
  );
}

/** A copied part, kept in this browser so it can be pasted into another project too. */
type Clip = Pick<BomItem, 'component_id' | 'rail' | 'extra_rails' | 'quantity' | 'unit_price_override' | 'notes'> & { rot: number };
function readClip(): Clip | null {
  try {
    return JSON.parse(window.localStorage.getItem('fs.clip') ?? 'null') as Clip | null;
  } catch {
    return null;
  }
}
function writeClip(clip: Clip) {
  try {
    window.localStorage.setItem('fs.clip', JSON.stringify(clip));
  } catch {
    // Storage blocked: copy and paste simply do nothing.
  }
}

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
const MOD = isMac ? '⌘' : 'Ctrl';
export const SHORTCUTS: { group: string; keys: [string[], string][] }[] = [
  {
    group: 'Selected part',
    keys: [
      [[MOD, 'D'], 'Duplicate'],
      [['Delete'], 'Delete'],
      [[MOD, 'R'], 'Rotate clockwise'],
      [[MOD, 'Shift', 'R'], 'Rotate anticlockwise'],
      [[MOD, 'C'], 'Copy'],
      [['←', '↑', '→', '↓'], 'Nudge (Shift: further)'],
      [['Esc'], 'Deselect'],
    ],
  },
  {
    group: 'Board',
    keys: [
      [[MOD, 'V'], 'Paste'],
      [[MOD, 'Z'], 'Undo'],
      [['A'], 'Add a part'],
      [[MOD, 'S'], 'Commit a version'],
      [['F'], 'Fit to screen'],
      [['1'], 'Canvas only'],
      [['2'], 'List only'],
      [['Delete'], 'Remove wire or joint'],
      [['?'], 'Shortcuts'],
    ],
  },
];

function Shortcuts({ onClose }: { onClose: () => void }) {
  return (
    <Modal title="Keyboard shortcuts" onClose={onClose} wide>
      <div className="ws-keys">
        {SHORTCUTS.map((g) => (
          <section key={g.group}>
            <h3>{g.group}</h3>
            <dl>
              {g.keys.map(([combo, what]) => (
                <div key={what}>
                  <dt>
                    {combo.map((k) => (
                      <kbd key={k}>{k}</kbd>
                    ))}
                  </dt>
                  <dd>{what}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </Modal>
  );
}
