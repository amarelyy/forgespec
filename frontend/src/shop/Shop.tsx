import { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import type { ShopKit as Kit, ShopKitSummary, ShopPart } from '../index';
import { errorText, useSession } from '../workspace/context';
import { WsIcon } from '../workspace/icons';
import { useStored } from '../workspace/useStored';
import { CartItem, KitArt, plural, rupiah, SHIPPING, useShop } from './cart';
import { checkCart, Fix, Issue, quickFix } from './checks';
import { Compare } from './Compare';
import { fromPackage, Pick, Picks, priceOf, toCart } from './picks';

export { rupiah };
const signed = (v: number) => (v === 0 ? 'same price' : `${v > 0 ? '+' : '−'}${rupiah(Math.abs(v))}`);

/** The specs worth showing on a part, in plain words. */
const SPECS: [string, (v: number) => string][] = [
  ['thrust_g', (v) => `${v} g thrust`],
  ['current_a', (v) => `${v} A`],
  ['capacity_mah', (v) => `${v} mAh`],
  ['c_rating', (v) => `${v}C`],
  ['voltage_v', (v) => `${v} V`],
  ['voltage_max_v', (v) => `up to ${v} V`],
  ['rpm', (v) => `${v} RPM`],
  ['logic_v', (v) => `${v} V logic`],
  ['solar_w', (v) => `${v} W panel`],
  ['weight_g', (v) => `${v} g`],
];
const chips = (p: ShopPart) =>
  SPECS.filter(([k]) => p.specs[k]).slice(0, 4).map(([k, f]) => f(p.specs[k]!));

const yesNo = (v: number) => (v ? 'Yes' : 'No');
/** Every spec the catalogue holds, as label and value, in a fixed order. Unknown keys fall to the end as they are. */
const SPEC_ROWS: [string, string, (v: number) => string][] = [
  ['voltage_v', 'Voltage', (v) => `${v} V`],
  ['voltage_max_v', 'Max voltage', (v) => `${v} V`],
  ['supply_v', 'Supply', (v) => `${v} V`],
  ['boost_v', 'Output', (v) => `${v} V`],
  ['logic_v', 'Logic level', (v) => `${v} V`],
  ['logic_min_v', 'Logic min', (v) => `${v} V`],
  ['logic_max_v', 'Logic max', (v) => `${v} V`],
  ['vin_min_v', 'Input min', (v) => `${v} V`],
  ['vin_max_v', 'Input max', (v) => `${v} V`],
  ['drop_v', 'Voltage drop', (v) => `${v} V`],
  ['current_a', 'Current', (v) => `${v} A`],
  ['peak_a', 'Peak current', (v) => `${v} A`],
  ['stall_a', 'Stall current', (v) => `${v} A`],
  ['max_a', 'Max discharge', (v) => `${v} A`],
  ['current_ma', 'Current draw', (v) => `${v} mA`],
  ['avg_ma', 'Average draw', (v) => `${v} mA`],
  ['capacity_mah', 'Capacity', (v) => `${v} mAh`],
  ['c_rating', 'Discharge rate', (v) => `${v}C`],
  ['solar_w', 'Solar panel', (v) => `${v} W`],
  ['thrust_g', 'Thrust', (v) => `${v} g`],
  ['rpm', 'Speed', (v) => `${v} RPM`],
  ['prop_in', 'Prop size', (v) => `${v}"`],
  ['adc', 'Analog inputs', (v) => `${v}`],
  ['uart_free', 'Free UARTs', (v) => `${v}`],
  ['uart_needed', 'UARTs needed', (v) => `${v}`],
  ['has_charger', 'Built-in charger', yesNo],
  ['mains', 'Mains powered', yesNo],
  ['weight_g', 'Weight', (v) => `${v} g`],
];
const specList = (p: ShopPart): [string, string][] => {
  const known = new Set(SPEC_ROWS.map(([k]) => k));
  return [
    ...SPEC_ROWS.filter(([k]) => p.specs[k] !== undefined).map(([k, label, f]): [string, string] => [label, f(p.specs[k]!)]),
    ...Object.entries(p.specs).filter(([k]) => !known.has(k)).map(([k, v]): [string, string] => [k.replace(/_/g, ' '), String(v)]),
  ];
};

/** All of a part's specs, folded away until asked for. */
function Specs({ part }: { part: ShopPart }) {
  const rows = specList(part);
  if (!rows.length) return null;
  return (
    <details className="sh-specs">
      <summary>
        Specifications
        <WsIcon name="chevron" />
      </summary>
      <dl>
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// Shop front
// ---------------------------------------------------------------------------------------------------------------------

export function ShopHome() {
  const { api } = useSession();
  const [kits, setKits] = useState<ShopKitSummary[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api.shop.kits().then(setKits, (e) => setError(errorText(e)));
  }, [api]);

  return (
    <section className="ws-page sh-page">
      <header className="rl-hero">
        <div>
          <h1>Shop</h1>
          <p className="sh-lead">Shop every component and build a kit</p>
        </div>
      </header>

      {error && <p className="ws-error" role="alert">{error}</p>}
      {!kits && !error && <p className="ws-muted">Loading kits…</p>}

      {kits && (
        <ul className="sh-kits" aria-label="Kits">
          {kits.map((k) => (
            <li key={k.id}>
              <Link to={k.id} className="sh-kit">
                <span className="sh-kit-art">
                  <KitArt kit={k.id} size={88} />
                </span>
                <strong>{k.name}</strong>
                <span className="sh-kit-line">{k.tagline}</span>
                <span className="sh-kit-foot">
                  {k.list_price && k.list_price > k.from_price && (
                    <s className="sh-was">
                      <span className="sr-only">Normal price </span>
                      {rupiah(k.list_price)}
                    </s>
                  )}
                  <span>
                    from <b>{rupiah(k.from_price)}</b>
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// One kit
// ---------------------------------------------------------------------------------------------------------------------

const fromCart = (kit: Kit, item: CartItem): Picks => {
  const base = fromPackage(kit, item.package_id);
  return Object.fromEntries(
    kit.slots.map((s) => {
      const l = item.lines.find((x) => x.slot === s.id);
      return [s.id, l ? { part: l.part_id, qty: l.qty, off: false } : { ...base[s.id]!, off: true }];
    }),
  );
};

const SIDE_MIN = 320;
const SIDE_MAX = 620;
const SIDE_DEFAULT = 400;

export function ShopKit() {
  const { kit: kitId = '' } = useParams();
  const { api } = useSession();
  const shop = useShop();
  const navigate = useNavigate();
  const location = useLocation();
  const editing = (location.state as { edit?: CartItem } | null)?.edit;
  const [data, setData] = useState<{ kit: Kit; parts: Map<string, ShopPart> } | null>(null);
  const [error, setError] = useState('');
  const [pkgId, setPkgId] = useState('');
  const [picks, setPicks] = useState<Picks>({});
  const [custom, setCustom] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState<Set<string>>(new Set());
  const [alert, setAlert] = useState<Issue[]>([]);
  const [added, setAdded] = useState('');
  const [side, setSide] = useStored('fs.shopside', SIDE_DEFAULT);
  const layoutRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);
  const [comparing, setComparing] = useState(false);

  useEffect(() => {
    setData(null);
    api.shop.kit(kitId).then(
      (r) => {
        setData({ kit: r.kit, parts: new Map(r.parts.map((p) => [p.id, p])) });
        if (editing && editing.kit_id === r.kit.id) {
          setPkgId(editing.package_id);
          setPicks(fromCart(r.kit, editing));
          setCustom(editing.custom);
          setEditId(editing.id);
        } else {
          setPkgId(r.kit.packages[0]!.id);
          setPicks(fromPackage(r.kit, r.kit.packages[0]!.id));
          setCustom(false);
          setEditId(null);
        }
      },
      (e) => setError(errorText(e)),
    );
    // Only a new kit, or a new cart item to edit, reloads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, kitId, editing?.id]);

  const kit = data?.kit;
  const parts = data?.parts;
  const cart = useMemo(() => (kit && parts && Object.keys(picks).length ? toCart(kit, parts, picks) : {}), [kit, parts, picks]);
  const result = useMemo(() => (kit ? checkCart(kit, cart) : { issues: [], stats: [] }), [kit, cart]);
  const fixes = useMemo(() => {
    const m = new Map<string, Fix | null>();
    if (kit && parts) for (const i of result.issues) m.set(i.id, quickFix(kit, parts, cart, i));
    return m;
  }, [kit, parts, cart, result]);

  // Esc closes the warning, like any popup.
  useEffect(() => {
    if (!alert.length) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setDismissed((d) => new Set([...d, ...alert.map((i) => i.id)]));
      setAlert([]);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (error)
    return (
      <section className="ws-page">
        <p className="ws-error" role="alert">{error}</p>
        <Link to=".." relative="path">
          Back to the shop
        </Link>
      </section>
    );
  if (!kit || !parts) return <p className="ws-wait">Loading kit…</p>;

  /** Every change of the cart goes through here, so new problems pop up the moment they appear. */
  const edit = (next: Picks) => {
    const after = checkCart(kit, toCart(kit, parts, next));
    const was = new Set(result.issues.map((i) => i.id));
    const now = new Set(after.issues.map((i) => i.id));
    // A problem that went away and comes back later deserves a new warning.
    const keep = new Set([...dismissed].filter((id) => now.has(id)));
    const fresh = after.issues.filter((i) => !was.has(i.id) && !keep.has(i.id));
    setDismissed(keep);
    setAlert(fresh.length ? fresh : alert.filter((i) => now.has(i.id)).map((i) => after.issues.find((x) => x.id === i.id)!));
    setPicks(next);
    setCustom(true);
    setAdded('');
  };
  const set = (slot: string, patch: Partial<Pick>) => edit({ ...picks, [slot]: { ...picks[slot]!, ...patch } });
  const applyFix = (fix: Fix) => {
    const next = { ...picks };
    for (const ch of fix.changes) next[ch.slot] = ch.part ? { ...next[ch.slot]!, part: ch.part.id, off: false } : { ...next[ch.slot]!, off: true };
    edit(next);
  };
  const dismiss = (ids: string[]) => {
    setDismissed(new Set([...dismissed, ...ids]));
    setAlert([]);
  };
  const choosePackage = (id: string) => {
    if (id === pkgId && !custom) return;
    setPkgId(id);
    setPicks(fromPackage(kit, id));
    setCustom(false);
    setDismissed(new Set());
    setAlert([]);
    setOpen(null);
    setAdded('');
  };

  const pkg = kit.packages.find((p) => p.id === pkgId)!;
  const subtotal = priceOf(parts, picks);
  const count = Object.values(picks).reduce((s, p) => s + (p.off ? 0 : p.qty), 0);
  const flagged = new Map<string, Issue['severity']>();
  for (const i of result.issues) for (const s of i.slots) if (flagged.get(s) !== 'error') flagged.set(s, i.severity);
  const errors = result.issues.filter((i) => i.severity === 'error').length;

  const asItem = (): CartItem => ({
    id: editId ?? `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    kit_id: kit.id,
    kit_name: kit.name,
    package_id: pkg.id,
    package_name: pkg.name,
    custom,
    lines: kit.slots
      .filter((s) => !picks[s.id]!.off)
      .map((s) => {
        const p = parts.get(picks[s.id]!.part)!;
        return { slot: s.id, label: s.label, part_id: p.id, name: p.name, qty: picks[s.id]!.qty, price: p.price };
      }),
    subtotal,
    issues: result.issues.map((i) => ({ title: i.title, severity: i.severity })),
    added_at: new Date().toISOString(),
  });
  const addToCart = () => {
    shop.put(asItem());
    setAdded(editId ? 'Cart updated.' : 'Added to your cart.');
    if (editId) {
      setEditId(null);
      navigate('.', { replace: true, state: null });
    }
  };

  // The divider between the parts and the summary: drag it, or use the arrow keys on it.
  const clamp = (w: number) => Math.round(Math.min(SIDE_MAX, Math.max(SIDE_MIN, w)));
  const startDrag = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const box = layoutRef.current!.getBoundingClientRect();
    setDragging(true);
    const move = (ev: PointerEvent) => setSide(clamp(box.right - ev.clientX - 8));
    const up = () => {
      setDragging(false);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };
  const keyDrag = (e: ReactKeyboardEvent) => {
    const step = e.shiftKey ? 60 : 20;
    if (e.key === 'ArrowLeft') setSide((w) => clamp(w + step));
    else if (e.key === 'ArrowRight') setSide((w) => clamp(w - step));
    else if (e.key === 'Home') setSide(SIDE_MAX);
    else if (e.key === 'End') setSide(SIDE_MIN);
    else return;
    e.preventDefault();
  };

  return (
    <section className="ws-page sh-page sh-kitpage">
      <header className="rl-hero sh-kithead">
        <KitArt kit={kit.id} size={56} />
        <div>
          <nav className="sh-crumbs" aria-label="Breadcrumb">
            <Link to=".." relative="path">
              Shop
            </Link>
            <span aria-hidden="true">/</span>
            <span>{kit.name}</span>
          </nav>
          <h1>{kit.name}</h1>
        </div>
      </header>

      <div className={`sh-layout${dragging ? ' is-dragging' : ''}`} ref={layoutRef} style={{ ['--side' as string]: `${side}px` }}>
        <div className="sh-build">
          <div className="sh-pkgbar">
            <button type="button" className="btn ws-sm" onClick={() => setComparing(true)}>
              <WsIcon name="compare" />
              Compare packages
            </button>
          </div>
          <div className="sh-packages" role="group" aria-label="Packages">
            {kit.packages.map((p) => {
              const on = p.id === pkgId;
              return (
                <button key={p.id} type="button" className={`sh-pkg${on ? ' is-on' : ''}`} aria-pressed={on} onClick={() => choosePackage(p.id)}>
                  <span className="sh-pkg-top">
                    <span className="sh-radio" aria-hidden="true" />
                    {p.badge && <span className="sh-house">{p.badge}</span>}
                  </span>
                  <strong>{p.name}</strong>
                  <span className="sh-pkg-sum">{p.summary}</span>
                  <b>{on && custom ? 'Customised' : rupiah(priceOf(parts, fromPackage(kit, p.id)))}</b>
                </button>
              );
            })}
          </div>
          {editId && <p className="sh-editing">Editing a kit from your cart. Save it with “Update cart”.</p>}

          <h2 className="sh-rows-title">Components</h2>
          <ul className="sh-rows" aria-label="Parts">
            {kit.slots.map((s) => {
              const pick = picks[s.id]!;
              const part = parts.get(pick.part)!;
              const flag = flagged.get(s.id);
              const isOpen = open === s.id;
              const neverPicked = pick.off && !pkg.picks[s.id] && !custom;
              return (
                <li key={s.id} className={`sh-row${pick.off ? ' is-off' : ''}${flag ? ` is-${flag}` : ''}`} aria-label={s.label}>
                  <div className="sh-row-main">
                    <span className="sh-slot">
                      {s.label}
                      {!s.required && <small>optional</small>}
                    </span>
                    {pick.off ? (
                      <span className="sh-out">{neverPicked ? 'Not in this package' : `Removed: ${part.name}`}</span>
                    ) : (
                      <>
                        <strong>
                          {part.name}
                          {part.house && <span className="sh-house">ForgeSpec-made</span>}
                        </strong>
                        <Specs key={part.id} part={part} />
                      </>
                    )}
                  </div>
                  <div className="sh-row-side">
                    {!pick.off && <b className="sh-price">{rupiah(part.price * pick.qty)}</b>}
                    {/* One column: the quantity box runs as wide as the buttons under it. */}
                    <div className="sh-ctrl">
                    {pick.off ? (
                      <button type="button" className="btn ws-sm" onClick={() => set(s.id, { off: false })}>
                        {neverPicked ? 'Add' : 'Add back'}
                      </button>
                    ) : (
                      <span className="sh-qty" role="group" aria-label={`How many: ${s.label}`}>
                        <button type="button" aria-label={`One less ${s.label}`} disabled={pick.qty <= 1} onClick={() => set(s.id, { qty: pick.qty - 1 })}>
                          <WsIcon name="minus" />
                        </button>
                        <output aria-live="polite">{pick.qty}</output>
                        <button type="button" aria-label={`One more ${s.label}`} disabled={pick.qty >= 20} onClick={() => set(s.id, { qty: pick.qty + 1 })}>
                          <WsIcon name="plus" />
                        </button>
                      </span>
                    )}
                    <span className="sh-acts">
                      {s.options.length > 1 && (
                        <button type="button" className="btn ws-sm" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : s.id)}>
                          {isOpen ? 'Close' : pick.off ? 'Choose' : 'Swap'}
                        </button>
                      )}
                      {!pick.off && (
                        <button type="button" className="btn ws-sm ws-danger" aria-label={`Remove ${s.label}`} onClick={() => (set(s.id, { off: true }), setOpen(null))}>
                          Remove
                        </button>
                      )}
                    </span>
                    </div>
                  </div>
                  {isOpen && (
                    <Options
                      kit={kit}
                      parts={parts}
                      picks={picks}
                      slot={s.id}
                      current={result.issues}
                      onPick={(id) => (edit({ ...picks, [s.id]: { ...pick, part: id, off: false } }), setOpen(null))}
                    />
                  )}
                </li>
              );
            })}
          </ul>
        </div>

        <div
          className="sh-split"
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize the summary"
          aria-valuemin={SIDE_MIN}
          aria-valuemax={SIDE_MAX}
          aria-valuenow={side}
          tabIndex={0}
          onPointerDown={startDrag}
          onKeyDown={keyDrag}
          onDoubleClick={() => setSide(SIDE_DEFAULT)}
          title="Drag to resize, double-click to reset"
        >
          <span />
        </div>

        <div className="sh-side">
          <section className="sh-box sh-buy" aria-label="Order summary">
            <h2>Your kit</h2>
            <p className="sh-from">
              {pkg.name}
              {custom && (
                <>
                  {' '}· customised{' '}
                  <button type="button" className="ws-link" onClick={() => choosePackage(pkgId)}>
                    Reset
                  </button>
                </>
              )}
            </p>
            <dl className="sh-money">
              <dt>{plural(count, 'part')}</dt>
              <dd>{rupiah(subtotal)}</dd>
              <dt>Shipping</dt>
              <dd>{rupiah(SHIPPING)}</dd>
              <dt className="sh-total">Total</dt>
              <dd className="sh-total">{rupiah(subtotal + SHIPPING)}</dd>
            </dl>
            <div className="sh-buttons">
              <button type="button" className="btn" disabled={!count} onClick={addToCart}>
                <WsIcon name="cart" />
                {editId ? 'Update cart' : 'Add to cart'}
              </button>
              <button type="button" className="btn btn-primary" disabled={!count} onClick={() => shop.checkout([asItem()])}>
                Buy now
              </button>
            </div>
            {added && (
              <p className="sh-added" role="status">
                <span>{added}</span>
                <button type="button" className="ws-link" onClick={() => shop.openDrawer('cart')}>
                  View cart ({shop.cart.length})
                </button>
              </p>
            )}
            {errors > 0 && <p className="sh-note">You can still order; you will be asked to confirm the {plural(errors, 'problem')} first.</p>}
          </section>

          <section className="sh-box sh-checks" aria-label="Checks">
            <h2>
              Checks <span className={`sh-verdict ${result.issues.length ? (errors ? 'is-error' : 'is-warning') : 'is-ok'}`}>{result.issues.length ? 'Conflicted' : 'All clear'}</span>
            </h2>
            {result.issues.length > 0 && (
              <ul>
                {result.issues.map((i) => {
                  const fix = fixes.get(i.id);
                  return (
                    <li key={i.id} className={`is-${i.severity}${dismissed.has(i.id) ? ' is-dismissed' : ''}`}>
                      <strong>{i.title}</strong>
                      <span>{i.detail}</span>
                      {fix && <FixButton fix={fix} onFix={applyFix} />}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {result.stats.length > 0 && (
            <section className="sh-box" aria-label="Performance">
              <h2>Performance</h2>
              <dl className="sh-stats">
                {result.stats.map((s) => (
                  <div key={s.label} className={s.tone ? `is-${s.tone}` : ''}>
                    <dt>{s.label}</dt>
                    <dd>{s.value}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}
        </div>
      </div>

      {comparing && (
        <Compare
          kit={kit}
          parts={parts}
          mine={picks}
          minePkg={pkgId}
          onClose={() => setComparing(false)}
          onUse={(next, pkg, isCustom) => {
            setPkgId(pkg);
            setPicks(next);
            setCustom(isCustom);
            setDismissed(new Set());
            setAlert([]);
            setOpen(null);
            setAdded('');
            setComparing(false);
          }}
        />
      )}

      {alert.length > 0 && <CheckAlert issues={alert} fixes={fixes} onFix={applyFix} onDismiss={() => dismiss(alert.map((i) => i.id))} />}
    </section>
  );
}

function FixButton({ fix, onFix }: { fix: Fix; onFix: (f: Fix) => void }) {
  const what = fix.changes.map((c) => (c.part ? `use ${c.part.name}` : 'remove it')).join(' + ');
  return (
    <button type="button" className="btn ws-sm sh-fix" onClick={() => onFix(fix)}>
      Fix: {what} <small>({signed(fix.delta)})</small>
    </button>
  );
}

/** The options of one slot, each with its price against the current pick and what it would do to the checks. */
function Options({ kit, parts, picks, slot, current, onPick }: { kit: Kit; parts: Map<string, ShopPart>; picks: Picks; slot: string; current: Issue[]; onPick: (id: string) => void }) {
  const s = kit.slots.find((x) => x.id === slot)!;
  const pick = picks[slot]!;
  const base = pick.off ? 0 : parts.get(pick.part)!.price * pick.qty;
  const was = new Set(current.map((i) => i.id));
  return (
    <div className="sh-options" role="radiogroup" aria-label={`Options for ${s.label}`}>
      {s.options.map((id) => {
        const p = parts.get(id)!;
        const on = !pick.off && id === pick.part;
        const after = checkCart(kit, toCart(kit, parts, { ...picks, [slot]: { ...pick, part: id, off: false } })).issues;
        const now = new Set(after.map((i) => i.id));
        const adds = after.filter((i) => !was.has(i.id) && i.severity === 'error').length;
        const warns = after.filter((i) => !was.has(i.id) && i.severity === 'warning').length;
        const clears = current.filter((i) => !now.has(i.id)).length;
        return (
          <button key={id} type="button" role="radio" aria-checked={on} className={on ? 'is-on' : ''} onClick={() => onPick(id)}>
            <span className="sh-opt-head">
              <strong>{p.name}</strong>
              <b>{on ? 'Selected' : signed(p.price * pick.qty - base)}</b>
            </span>
            {p.house && <span className="sh-house">ForgeSpec-made</span>}
            <span className="sh-chips">
              {chips(p).map((c) => (
                <span key={c}>{c}</span>
              ))}
              {!on && adds > 0 && <span className="is-error">Causes {plural(adds, 'problem')}</span>}
              {!on && !adds && warns > 0 && <span className="is-warning">{plural(warns, 'warning')}</span>}
              {!on && clears > 0 && <span className="is-ok">Fixes {clears}</span>}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** Pops up when a change breaks something. It never blocks: dismiss it and keep going. */
function CheckAlert({ issues, fixes, onFix, onDismiss }: { issues: Issue[]; fixes: Map<string, Fix | null>; onFix: (f: Fix) => void; onDismiss: () => void }) {
  const error = issues.some((i) => i.severity === 'error');
  return (
    <aside className={`sh-alert is-${error ? 'error' : 'warning'}`} role="alertdialog" aria-modal="false" aria-labelledby="sh-alert-title">
      <header>
        <span className="sh-alert-ico" aria-hidden="true">!</span>
        <h2 id="sh-alert-title">{error ? 'These parts will not work together' : 'Heads up'}</h2>
        <button type="button" className="ws-iconbtn" aria-label="Dismiss warning" onClick={onDismiss}>
          <WsIcon name="close" />
        </button>
      </header>
      <ul>
        {issues.map((i) => {
          const fix = fixes.get(i.id);
          return (
            <li key={i.id}>
              <strong>{i.title}</strong>
              <span>{i.detail}</span>
              {fix && <FixButton fix={fix} onFix={onFix} />}
            </li>
          );
        })}
      </ul>
      <footer>
        <button type="button" className="btn ws-sm" onClick={onDismiss}>
          Dismiss
        </button>
      </footer>
    </aside>
  );
}
