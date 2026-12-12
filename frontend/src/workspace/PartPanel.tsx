import { FormEvent, useState } from 'react';
import { Link } from 'react-router';
import type { BomItem, BomSpecValue, ItemPatch } from '../index';
import { CATEGORY_PICTURE } from '../ui/catalog';
import { partBlurb, readableSpec, specLabel } from '../ui/format';
import { PartArt } from '../ui/PartArt';
import { money } from './context';
import { WsIcon } from './icons';
import { issueText, railLabel, specEntries } from './layout';

interface Props {
  item: BomItem;
  rails: string[];
  canEdit: boolean;
  onClose: () => void;
  onPatch: (patch: ItemPatch) => void;
  onOverride: (key: string, value: number, unit: string | null) => void;
  onReset: (key: string) => void;
  onRemove: () => void;
}

/** Right panel for one part, in two parts: what the component is, then its specifications (US-04, US-06). */
export function PartPanel({ item, rails, canEdit, onClose, onPatch, onOverride, onReset, onRemove }: Props) {
  const [editing, setEditing] = useState(false);
  const bad = new Set(item.compatibility.issues.flatMap((i) => i.attributes));
  const c = item.component;
  const specs = specEntries(item);

  return (
    <>
      <section className="pp-section" aria-labelledby="pp-component">
        <div className="pp-bar">
          <h2 id="pp-component">Component</h2>
          <button type="button" className="pp-x" aria-label="Close part panel" onClick={onClose}>
            <WsIcon name="close" />
          </button>
        </div>
        <div className="pp-id">
          <PartArt mpn={c.mpn} kind={CATEGORY_PICTURE[c.category] ?? 'mcu'} className="pp-art" silk={false} />
          <p className="pp-mpn mono">{c.mpn}</p>
          <p className="pp-blurb">{partBlurb(c)}</p>
        </div>
        <div className="pp-buy">
          <span>{item.unit_price === null ? 'No price yet' : `${money(item.unit_price)} each`}</span>
          <Link className="btn ws-sm" to={`../library?part=${item.component_id}`} relative="path">
            Details
          </Link>
        </div>

        {item.compatibility.issues.length > 0 && (
          <ul className="ws-issues">
            {item.compatibility.issues.map((i) => (
              <li key={`${i.rule_id}${i.message}`} className={`is-${i.severity}`}>
                <b>{i.rule_name}</b>
                {/* Reference labels (U1, R3) mean nothing here; the part numbers that follow them are enough. */}
                <span>{issueText(i.message, i.rule_name).replace(/\b(?:U|R|C|D|Q|J|L|IC)\d+\s+(?=\S)/g, '')}</span>
              </li>
            ))}
          </ul>
        )}
        {c.supply_risk.reasons.length > 0 && <p className="pp-risk">Supply risk: {c.supply_risk.reasons.join(', ')}.</p>}

        <div className="pp-controls">
          <label>
            Rail
            <select value={item.rail} disabled={!canEdit} onChange={(e) => onPatch({ rail: e.target.value })}>
              {rails.map((r) => (
                <option key={r} value={r}>
                  {railLabel(r)}
                </option>
              ))}
            </select>
          </label>
          <Quantity value={item.quantity} canEdit={canEdit} onChange={(q) => onPatch({ quantity: q })} />
        </div>
      </section>

      <section className="pp-section" aria-labelledby="pp-specs">
        <div className="pp-bar">
          <h2 id="pp-specs">Specifications</h2>
          {canEdit && specs.length > 0 && (
            <button type="button" className="pp-barbtn" aria-pressed={editing} onClick={() => setEditing((e) => !e)}>
              {editing ? 'Done' : 'Edit values'}
            </button>
          )}
        </div>
        {specs.length === 0 ? (
          <p className="ws-muted">No specifications yet</p>
        ) : (
          <dl className="pp-specs">
            {specs.map(([key, spec]) => (
              <Spec key={key} name={key} spec={spec} bad={bad.has(key)} editing={editing && canEdit} onSave={onOverride} onReset={onReset} />
            ))}
          </dl>
        )}
      </section>

      {canEdit && (
        <div className="pp-actions">
          <button type="button" className="btn ws-sm ws-danger" onClick={onRemove}>
            Remove part
          </button>
        </div>
      )}
    </>
  );
}

/** How many of this part the build needs: a small stepper, typed values still allowed. */
function Quantity({ value, canEdit, onChange }: { value: number; canEdit: boolean; onChange: (q: number) => void }) {
  const set = (q: number) => q >= 1 && q !== value && onChange(q);
  return (
    <div className="pp-qty" role="group" aria-labelledby="pp-qty-label">
      <span id="pp-qty-label">Quantity</span>
      <span className="pp-stepper">
        <button type="button" aria-label="One fewer" disabled={!canEdit || value <= 1} onClick={() => set(value - 1)}>
          <WsIcon name="minus" />
        </button>
        <input
          key={value}
          aria-label="Quantity"
          type="number"
          min={1}
          defaultValue={value}
          disabled={!canEdit}
          onBlur={(e) => {
            const q = Math.floor(Number(e.target.value));
            if (q >= 1) set(q);
            else e.target.value = String(value);
          }}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        />
        <button type="button" aria-label="One more" disabled={!canEdit} onClick={() => set(value + 1)}>
          <WsIcon name="plus" />
        </button>
      </span>
    </div>
  );
}

interface SpecProps {
  name: string;
  spec: BomSpecValue;
  bad: boolean;
  editing: boolean;
  onSave: Props['onOverride'];
  onReset: Props['onReset'];
}

/** One specification: its name and value on a line. In edit mode the value becomes a field for correcting the parser. */
function Spec({ name, spec, bad, editing, onSave, onReset }: SpecProps) {
  const [draft, setDraft] = useState(spec.value === null ? '' : String(spec.value));
  const changed = draft.trim() !== '' && Number.isFinite(Number(draft)) && Number(draft) !== spec.value;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (changed) onSave(name, Number(draft), spec.unit);
  };
  const shown = readableSpec(spec) || 'Unknown';
  return (
    <div className={`pp-spec${bad ? ' is-bad' : ''}`}>
      <dt>
        <label htmlFor={editing ? `spec-${name}` : undefined}>{specLabel(name)}</label>
      </dt>
      <dd>
        {editing ? (
          <form className="pp-spec-edit" onSubmit={submit}>
            <input id={`spec-${name}`} inputMode="decimal" value={draft} onChange={(e) => setDraft(e.target.value)} />
            <span>{spec.unit}</span>
            {changed && (
              <button type="submit" className="ws-link">
                Save
              </button>
            )}
            {spec.overridden && !changed && (
              <button type="button" className="ws-link" onClick={() => onReset(name)}>
                Reset
              </button>
            )}
          </form>
        ) : (
          // The datasheet's own wording stays one hover away for anyone checking the parse.
          <span title={spec.raw ? `Datasheet: ${spec.raw}` : undefined}>
            {shown}
            {spec.overridden && <small className="pp-edited">edited</small>}
          </span>
        )}
      </dd>
    </div>
  );
}
