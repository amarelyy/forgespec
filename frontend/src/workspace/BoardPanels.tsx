import { FormEvent, useState } from 'react';
import type { BomItem } from '../index';
import { WsIcon } from './icons';
import { RailGeo, railLabel } from './layout';
import { Pcb, PCB_COLORS, PcbColor, RAIL_COLORS, Silk, TEXT_SIZES } from './pcb';

/** The panel's blue title bar for things without a name of their own (a text label). */
function Head({ kind }: { kind: string }) {
  return (
    <div className="pp-bar is-kind">
      <h2>{kind}</h2>
    </div>
  );
}

/** Close sits at the foot of the panel, under everything else. */
function Foot({ kind, onClose }: { kind: string; onClose: () => void }) {
  return (
    <button type="button" className="btn ws-sm bp-close" aria-label={`Close ${kind} settings`} onClick={onClose}>
      <WsIcon name="close" />
      Close
    </button>
  );
}

function Swatches<T extends string>({ label, value, options, onPick }: { label: string; value: T; options: { id: T; color: string; name: string }[]; onPick: (v: T) => void }) {
  return (
    <fieldset className="bp-swatches">
      <legend>{label}</legend>
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          className={o.id === value ? 'is-on' : ''}
          style={{ ['--sw' as string]: o.color || 'var(--accent)' }}
          aria-label={o.name}
          aria-pressed={o.id === value}
          title={o.name}
          onClick={() => onPick(o.id)}
        />
      ))}
    </fieldset>
  );
}

/**
 * The blue title bar shows the name itself, with Edit beside it; editing swaps the bar for a field.
 * Saved on submit, so a half-typed name never reaches the server.
 */
function NameBar({ label, value, shown, disabled, onSave }: { label: string; value: string; shown?: string; disabled?: boolean; onSave: (v: string) => Promise<string | void> | string | void }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const [error, setError] = useState('');
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const v = draft.trim();
    if (!v) return;
    const problem = v === value ? '' : (await onSave(v)) || '';
    setError(problem);
    if (!problem) setEditing(false);
  };
  if (!editing) {
    return (
      <div className="pp-bar">
        <h2>{shown ?? value}</h2>
        {!disabled && (
          <button type="button" className="pp-barbtn" aria-label={`Edit ${label.toLowerCase()}`} onClick={() => (setDraft(value), setEditing(true))}>
            Edit
          </button>
        )}
      </div>
    );
  }
  return (
    <>
      <form className="pp-bar bp-rename" onSubmit={submit}>
        <input aria-label={label} value={draft} onChange={(e) => (setDraft(e.target.value), setError(''))} maxLength={40} autoFocus />
        <button type="submit" className="pp-barbtn is-solid" disabled={!draft.trim()}>
          Save
        </button>
        <button type="button" className="pp-x" aria-label="Cancel" onClick={() => (setEditing(false), setError(''))}>
          <WsIcon name="close" />
        </button>
      </form>
      {error && <p className="ws-error" role="alert">{error}</p>}
    </>
  );
}

interface RailProps {
  rail: string;
  rails: string[];
  items: BomItem[];
  geo: RailGeo;
  color: string;
  canEdit: boolean;
  onClose: () => void;
  onRename: (to: string) => Promise<string | void>;
  onColor: (color: string) => void;
  onLength: (width: number) => void;
  onOpenPart: (itemId: string) => void;
  onMoveHere: (itemId: string) => void;
  onConnect: (itemId: string) => void;
  onUnplug: (itemId: string) => void;
  onMoveAll: (to: string) => void;
  onDelete: () => void;
}

/**
 * Settings of one rail. Which rail a part sits on can also be changed from the part's own panel;
 * here it is the other way round: the rail and every part on it.
 */
export function RailPanel(p: RailProps) {
  const main = p.items.filter((i) => i.rail === p.rail);
  const extra = p.items.filter((i) => i.rail !== p.rail && (i.extra_rails ?? []).includes(p.rail));
  const others = p.items.filter((i) => i.rail !== p.rail && !(i.extra_rails ?? []).includes(p.rail));
  const [pick, setPick] = useState('');
  const [target, setTarget] = useState(p.rails.find((r) => r !== p.rail) ?? '');
  const [sure, setSure] = useState(false);
  const name = (i: BomItem) => `${i.designator || '—'} ${i.component.mpn}`;

  return (
    <div className="bp">
      <NameBar key={p.rail} label="Rail name" value={p.rail} shown={railLabel(p.rail)} disabled={!p.canEdit} onSave={p.onRename} />
      <div className="bp-group">
        <Swatches
          label="Colour"
          value={p.color}
          options={RAIL_COLORS.map((c, n) => ({ id: c, color: c, name: n === 0 ? 'Theme colour' : c }))}
          onPick={p.onColor}
        />
        <label className="bp-field">
          Length
          <input type="number" min={240} step={10} value={Math.round(p.geo.width)} onChange={(e) => Number(e.target.value) >= 240 && p.onLength(Number(e.target.value))} />
        </label>
      </div>

      <section className="bp-sec" aria-label="Parts on this rail">
        <h3>
          On this rail <span>{main.length}</span>
        </h3>
        {main.length ? (
          <ul className="bp-parts">
            {main.map((i) => (
              <li key={i.id}>
                <button type="button" className="ws-link" onClick={() => p.onOpenPart(i.id)}>
                  {name(i)}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="ws-muted">No parts yet</p>
        )}
        {extra.length > 0 && (
          <>
            <h3>
              Also wired here <span>{extra.length}</span>
            </h3>
            <ul className="bp-parts">
              {extra.map((i) => (
                <li key={i.id}>
                  <button type="button" className="ws-link" onClick={() => p.onOpenPart(i.id)}>
                    {name(i)}
                  </button>
                  {p.canEdit && (
                    <button type="button" className="btn ws-sm" onClick={() => p.onUnplug(i.id)}>
                      Unplug
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
        {p.canEdit && others.length > 0 && (
          <div className="bp-add">
            <label className="bp-field">
              Bring a part to this rail
              <select value={pick} onChange={(e) => setPick(e.target.value)}>
                <option value="">Pick a part…</option>
                {others.map((i) => (
                  <option key={i.id} value={i.id}>
                    {name(i)} (on {railLabel(i.rail)})
                  </option>
                ))}
              </select>
            </label>
            <span className="bp-row">
              <button type="button" className="btn btn-primary ws-sm" disabled={!pick} onClick={() => (p.onMoveHere(pick), setPick(''))} title="Make this its main rail">
                Move here
              </button>
              <button type="button" className="btn ws-sm" disabled={!pick} onClick={() => (p.onConnect(pick), setPick(''))} title="Keep its main rail and wire it here too">
                Also wire here
              </button>
            </span>
          </div>
        )}
      </section>

      {p.canEdit && (
        <section className="bp-sec bp-danger" aria-label="Remove rail">
          {main.length ? (
            <>
              <p className="ws-muted">Move its parts to delete</p>
              <span className="bp-row">
                <select value={target} onChange={(e) => setTarget(e.target.value)} aria-label="Move every part to">
                  {p.rails
                    .filter((r) => r !== p.rail)
                    .map((r) => (
                      <option key={r} value={r}>
                        {railLabel(r)}
                      </option>
                    ))}
                </select>
                <button type="button" className="btn ws-sm" onClick={() => p.onMoveAll(target)}>
                  Move all
                </button>
              </span>
            </>
          ) : sure ? (
            <span className="bp-row bp-confirm">
              <span>Delete {railLabel(p.rail)}?</span>
              <button type="button" className="btn ws-sm" onClick={() => setSure(false)}>
                No
              </button>
              <button type="button" className="btn ws-sm ws-btn-danger" onClick={p.onDelete}>
                Yes, delete
              </button>
            </span>
          ) : (
            <button type="button" className="btn ws-sm ws-danger" onClick={() => setSure(true)}>
              Delete rail
            </button>
          )}
        </section>
      )}
      <Foot kind="rail" onClose={p.onClose} />
    </div>
  );
}

interface PcbProps {
  pcb: Pcb;
  onClose: () => void;
  onChange: (patch: Partial<Pcb>) => void;
  onFit: () => void;
  onAddText: () => void;
  onDelete: () => void;
}

export function PcbPanel({ pcb, onClose, onChange, onFit, onAddText, onDelete }: PcbProps) {
  return (
    <div className="bp">
      <NameBar key={pcb.id} label="Board name" value={pcb.name} onSave={(v) => onChange({ name: v })} />
      <Swatches
        label="Solder mask"
        value={pcb.color}
        options={(Object.keys(PCB_COLORS) as PcbColor[]).map((c) => ({ id: c, color: PCB_COLORS[c], name: c[0]!.toUpperCase() + c.slice(1) }))}
        onPick={(color) => onChange({ color })}
      />
      <div className="bp-two">
        <label className="bp-field">
          Width
          <input type="number" min={160} step={10} value={pcb.w} onChange={(e) => Number(e.target.value) >= 160 && onChange({ w: Number(e.target.value) })} />
        </label>
        <label className="bp-field">
          Height
          <input type="number" min={120} step={10} value={pcb.h} onChange={(e) => Number(e.target.value) >= 120 && onChange({ h: Number(e.target.value) })} />
        </label>
      </div>
      <div className="bp-stack">
        <button type="button" className="btn ws-sm" onClick={onFit} title="Resize the board round every rail and part">
          Fit to parts
        </button>
        <button type="button" className="btn ws-sm" onClick={onAddText}>
          Add text on it
        </button>
      </div>
      <section className="bp-sec bp-danger">
        <button type="button" className="btn ws-sm ws-danger" onClick={onDelete} title="The parts on it stay">
          Delete board
        </button>
      </section>
      <Foot kind="board" onClose={onClose} />
    </div>
  );
}

export function SilkPanel({ silk, onClose, onChange, onDelete }: { silk: Silk; onClose: () => void; onChange: (patch: Partial<Silk>) => void; onDelete: () => void }) {
  return (
    <div className="bp">
      <Head kind="Text" />
      <label className="bp-field">
        <span className="sr-only">Text</span>
        <textarea rows={3} value={silk.text} maxLength={200} onChange={(e) => onChange({ text: e.target.value })} autoFocus />
      </label>
      <fieldset className="bp-seg">
        <legend>Size</legend>
        {TEXT_SIZES.map(([size, name]) => (
          <button key={size} type="button" aria-pressed={silk.size === size} onClick={() => onChange({ size })}>
            {name}
          </button>
        ))}
      </fieldset>
      <fieldset className="bp-seg">
        <legend>Style</legend>
        <button type="button" aria-pressed={silk.tone === 'silk'} onClick={() => onChange({ tone: 'silk' })}>
          Silkscreen
        </button>
        <button type="button" aria-pressed={silk.tone === 'ink'} onClick={() => onChange({ tone: 'ink' })}>
          Plain note
        </button>
      </fieldset>
      <section className="bp-sec bp-danger">
        <button type="button" className="btn ws-sm ws-danger" onClick={onDelete}>
          Delete text
        </button>
      </section>
      <Foot kind="text" onClose={onClose} />
    </div>
  );
}
