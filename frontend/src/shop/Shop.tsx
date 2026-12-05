import { FormEvent, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router';
import type { ShopKit as Kit, ShopKitSummary, ShopOrder, ShopPart } from '../index';
import { errorText, useSession } from '../workspace/context';
import { WsIcon } from '../workspace/icons';
import { Modal } from '../workspace/Modal';
import { Cart, checkCart, Fix, Issue, quickFix } from './checks';

export const rupiah = (v: number) => `Rp ${Math.round(v).toLocaleString('id-ID')}`;
const signed = (v: number) => (v === 0 ? 'same price' : `${v > 0 ? '+' : '−'}${rupiah(Math.abs(v))}`);
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const day = (iso: string) => {
  const t = Date.parse(iso);
  return Number.isNaN(t) ? '' : new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
};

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

// ---------------------------------------------------------------------------------------------------------------------
// Shop front: kits and your orders
// ---------------------------------------------------------------------------------------------------------------------

export function ShopHome() {
  const { api } = useSession();
  const [kits, setKits] = useState<ShopKitSummary[] | null>(null);
  const [orders, setOrders] = useState<ShopOrder[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    api.shop.kits().then(setKits, (e) => setError(errorText(e)));
    api.shop.orders().then(setOrders, () => undefined);
  }, [api]);

  const names = new Map((kits ?? []).map((k) => [k.id, k.name]));

  return (
    <section className="ws-page sh-page">
      <header className="rl-hero">
        <div>
          <h1>Shop</h1>
          <p className="ws-muted">Kits with every part a project needs. Start from a package, swap or remove any part, and ForgeSpec checks that what you order works together.</p>
        </div>
      </header>

      {error && <p className="ws-error" role="alert">{error}</p>}
      {!kits && !error && <p className="ws-muted">Loading kits…</p>}

      {kits && (
        <ul className="sh-kits" aria-label="Kits">
          {kits.map((k) => (
            <li key={k.id}>
              <Link to={k.id} className="sh-kit">
                <span className="sh-kit-art" aria-hidden="true" data-kit={k.id} />
                <span className="sh-tags">
                  {k.tags.map((t) => (
                    <span key={t}>{t}</span>
                  ))}
                </span>
                <strong>{k.name}</strong>
                <span className="ws-muted">{k.tagline}</span>
                <span className="sh-kit-foot">
                  <span>
                    from <b>{rupiah(k.from_price)}</b>
                  </span>
                  <span className="ws-muted">
                    {plural(k.packages, 'package')}
                    {k.house && ' · ForgeSpec-made option'}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <section className="sh-orders" aria-label="Your orders">
        <h2>Your orders</h2>
        {orders.length ? (
          <table className="sh-table">
            <thead>
              <tr>
                <th>Order</th>
                <th>Kit</th>
                <th>Items</th>
                <th>Total</th>
                <th>Status</th>
                <th>Placed</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((o) => (
                <tr key={o.id}>
                  <td className="mono">#{o.number}</td>
                  <td>{names.get(o.kit_id) ?? o.kit_id}</td>
                  <td>{plural(o.lines.reduce((s, l) => s + l.qty, 0), 'part')}</td>
                  <td>{rupiah(o.total)}</td>
                  <td>
                    <span className="sh-status">{o.status === 'placed' ? 'Waiting for confirmation' : o.status}</span>
                  </td>
                  <td>{day(o.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="ws-muted">No orders yet.</p>
        )}
      </section>
    </section>
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// One kit: pick a package, then tweak it
// ---------------------------------------------------------------------------------------------------------------------

interface Pick {
  part: string;
  qty: number;
  /** Left out of the order; the part is kept so it can be added back. */
  off: boolean;
}
type Picks = Record<string, Pick>;

const fromPackage = (kit: Kit, pkgId: string): Picks => {
  const pkg = kit.packages.find((p) => p.id === pkgId) ?? kit.packages[0]!;
  return Object.fromEntries(kit.slots.map((s) => [s.id, { part: pkg.picks[s.id] ?? s.options[0]!, qty: s.qty, off: !pkg.picks[s.id] }]));
};

const toCart = (kit: Kit, parts: Map<string, ShopPart>, picks: Picks): Cart =>
  Object.fromEntries(kit.slots.map((s) => [s.id, picks[s.id]!.off ? undefined : { part: parts.get(picks[s.id]!.part)!, qty: picks[s.id]!.qty }]));

const priceOf = (parts: Map<string, ShopPart>, picks: Picks) =>
  Object.values(picks).reduce((sum, p) => sum + (p.off ? 0 : parts.get(p.part)!.price * p.qty), 0);

export function ShopKit() {
  const { kit: kitId = '' } = useParams();
  const { api } = useSession();
  const [data, setData] = useState<{ kit: Kit; parts: Map<string, ShopPart>; shipping: number } | null>(null);
  const [error, setError] = useState('');
  const [pkgId, setPkgId] = useState('');
  const [picks, setPicks] = useState<Picks>({});
  const [custom, setCustom] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState<Set<string>>(new Set());
  const [alert, setAlert] = useState<Issue[]>([]);
  const [undo, setUndo] = useState<{ label: string; pkgId: string; picks: Picks; custom: boolean } | null>(null);
  const [checkout, setCheckout] = useState(false);

  useEffect(() => {
    setData(null);
    api.shop.kit(kitId).then(
      (r) => {
        setData({ kit: r.kit, parts: new Map(r.parts.map((p) => [p.id, p])), shipping: r.shipping });
        setPkgId(r.kit.packages[0]!.id);
        setPicks(fromPackage(r.kit, r.kit.packages[0]!.id));
      },
      (e) => setError(errorText(e)),
    );
  }, [api, kitId]);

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

  if (error) return <section className="ws-page"><p className="ws-error" role="alert">{error}</p><Link to=".." relative="path">Back to the shop</Link></section>;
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
    setUndo(null);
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
    const label = custom ? 'your changes' : kit.packages.find((p) => p.id === pkgId)!.name;
    setUndo({ label, pkgId, picks, custom });
    setPkgId(id);
    setPicks(fromPackage(kit, id));
    setCustom(false);
    setDismissed(new Set());
    setAlert([]);
    setOpen(null);
  };
  const restore = () => {
    if (!undo) return;
    setPkgId(undo.pkgId);
    setPicks(undo.picks);
    setCustom(undo.custom);
    setUndo(null);
  };

  const pkg = kit.packages.find((p) => p.id === pkgId)!;
  const subtotal = priceOf(parts, picks);
  const count = Object.values(picks).reduce((s, p) => s + (p.off ? 0 : p.qty), 0);
  const flagged = new Map<string, Issue['severity']>();
  for (const i of result.issues) for (const s of i.slots) if (flagged.get(s) !== 'error') flagged.set(s, i.severity);
  const errors = result.issues.filter((i) => i.severity === 'error').length;

  return (
    <section className="ws-page sh-page sh-kitpage">
      <nav className="sh-crumbs" aria-label="Breadcrumb">
        <Link to=".." relative="path">Shop</Link>
        <span aria-hidden="true">/</span>
        <span>{kit.name}</span>
      </nav>
      <header className="rl-hero">
        <div>
          <h1>{kit.name}</h1>
          <p className="ws-muted">{kit.description}</p>
        </div>
      </header>

      <div className="sh-layout">
        <div className="sh-build">
          <section aria-label="Packages">
            <h2 className="sh-h">1. Start from a package</h2>
            <div className="sh-packages">
              {kit.packages.map((p) => {
                const on = p.id === pkgId;
                return (
                  <button key={p.id} type="button" className={`sh-pkg${on ? ' is-on' : ''}`} aria-pressed={on} onClick={() => choosePackage(p.id)}>
                    {p.badge && <span className="sh-house">{p.badge}</span>}
                    <strong>{p.name}</strong>
                    <span className="ws-muted">{p.summary}</span>
                    <b>{on && custom ? 'Customised' : rupiah(priceOf(parts, fromPackage(kit, p.id)))}</b>
                  </button>
                );
              })}
            </div>
            {undo && (
              <p className="sa-notice" role="status">
                <span>Switched to {pkg.name}.</span>
                <button type="button" className="ws-link" onClick={restore}>
                  Undo, back to {undo.label}
                </button>
              </p>
            )}
          </section>

          <section aria-label="Parts">
            <h2 className="sh-h">2. Make it yours</h2>
            <p className="ws-muted sh-sub">Swap a part for a faster or cheaper one, change how many, or remove what you already have.</p>
            <ul className="sh-rows">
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
                          <span className="ws-muted">{part.blurb}</span>
                          <span className="sh-chips">
                            {chips(part).map((c) => (
                              <span key={c}>{c}</span>
                            ))}
                          </span>
                        </>
                      )}
                    </div>
                    <div className="sh-row-side">
                      {pick.off ? (
                        <button type="button" className="btn ws-sm" onClick={() => set(s.id, { off: false })}>
                          {neverPicked ? `Add ${part.name.split(' ').slice(0, 3).join(' ')}` : 'Add back'}
                        </button>
                      ) : (
                        <>
                          <span className="sh-qty" role="group" aria-label={`How many: ${s.label}`}>
                            <button type="button" aria-label={`One less ${s.label}`} disabled={pick.qty <= 1} onClick={() => set(s.id, { qty: pick.qty - 1 })}>
                              −
                            </button>
                            <output aria-live="polite">{pick.qty}</output>
                            <button type="button" aria-label={`One more ${s.label}`} disabled={pick.qty >= 20} onClick={() => set(s.id, { qty: pick.qty + 1 })}>
                              +
                            </button>
                          </span>
                          <b className="sh-price">{rupiah(part.price * pick.qty)}</b>
                        </>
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
          </section>
        </div>

        <aside className="sh-summary" aria-label="Order summary">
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
            <dd>{rupiah(data.shipping)}</dd>
            <dt className="sh-total">Total</dt>
            <dd className="sh-total">{rupiah(subtotal + data.shipping)}</dd>
          </dl>

          {result.stats.length > 0 && (
            <dl className="sh-stats" aria-label="How it will perform">
              {result.stats.map((s) => (
                <div key={s.label} className={s.tone ? `is-${s.tone}` : ''}>
                  <dt>{s.label}</dt>
                  <dd>{s.value}</dd>
                </div>
              ))}
            </dl>
          )}

          <section className="sh-checks" aria-label="Checks">
            <h3>
              Checks <span>{result.issues.length ? `${result.issues.length} to look at` : 'all clear'}</span>
            </h3>
            {result.issues.length ? (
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
            ) : (
              <p className="sh-clear">Every part works with the others.</p>
            )}
          </section>

          <button type="button" className="btn btn-primary sh-checkout" disabled={!count} onClick={() => setCheckout(true)}>
            Checkout · {rupiah(subtotal + data.shipping)}
          </button>
          {errors > 0 && <p className="ws-muted sh-note">You can still order; you will be asked to confirm the {plural(errors, 'problem')} first.</p>}
        </aside>
      </div>

      {alert.length > 0 && !checkout && <CheckAlert issues={alert} fixes={fixes} onFix={applyFix} onDismiss={() => dismiss(alert.map((i) => i.id))} />}

      {checkout && (
        <Checkout
          kit={kit}
          pkgId={custom ? null : pkgId}
          picks={picks}
          parts={parts}
          shipping={data.shipping}
          issues={result.issues}
          onClose={() => setCheckout(false)}
        />
      )}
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
              {p.house && <span className="sh-house">ForgeSpec-made</span>}
              <b>{on ? 'Selected' : signed(p.price * pick.qty - base)}</b>
            </span>
            <span className="ws-muted">{p.blurb}</span>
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

function Checkout(p: { kit: Kit; pkgId: string | null; picks: Picks; parts: Map<string, ShopPart>; shipping: number; issues: Issue[]; onClose: () => void }) {
  const { api, user } = useSession();
  const [form, setForm] = useState({ name: user.name ?? '', phone: '', address: '', note: '' });
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [order, setOrder] = useState<ShopOrder | null>(null);
  const lines = p.kit.slots.filter((s) => !p.picks[s.id]!.off).map((s) => ({ slot: s.id, part_id: p.picks[s.id]!.part, qty: p.picks[s.id]!.qty }));
  const subtotal = priceOf(p.parts, p.picks);
  const errors = p.issues.filter((i) => i.severity === 'error');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const contact = { name: form.name, phone: form.phone, address: form.address, ...(form.note.trim() ? { note: form.note } : {}) };
      setOrder(await api.shop.order({ kit_id: p.kit.id, package_id: p.pkgId, lines, contact, acknowledged: p.issues.map((i) => i.title) }));
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  if (order)
    return (
      <Modal title="Order placed" onClose={p.onClose}>
        <div className="sh-done">
          <p>
            Order <b className="mono">#{order.number}</b> for the {p.kit.name} is in: {plural(order.lines.reduce((s, l) => s + l.qty, 0), 'part')}, {rupiah(order.total)} with shipping.
          </p>
          <p className="ws-muted">We will contact you on {order.contact.phone} to confirm before anything ships.</p>
          <span className="bp-row">
            <Link className="btn btn-primary ws-sm" to=".." relative="path">
              See your orders
            </Link>
            <button type="button" className="btn ws-sm" onClick={p.onClose}>
              Keep browsing
            </button>
          </span>
        </div>
      </Modal>
    );

  const field = (k: keyof typeof form) => ({ value: form[k], onChange: (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value }) });

  return (
    <Modal title="Checkout" onClose={p.onClose}>
      <form className="sh-form" onSubmit={submit}>
        <ul className="sh-lines">
          {lines.map((l) => {
            const part = p.parts.get(l.part_id)!;
            return (
              <li key={l.slot}>
                <span>
                  {l.qty} × {part.name}
                </span>
                <b>{rupiah(part.price * l.qty)}</b>
              </li>
            );
          })}
          <li className="ws-muted">
            <span>Shipping</span>
            <b>{rupiah(p.shipping)}</b>
          </li>
          <li className="sh-total">
            <span>Total</span>
            <b>{rupiah(subtotal + p.shipping)}</b>
          </li>
        </ul>

        {p.issues.length > 0 && (
          <div className={`sh-warnbox is-${errors.length ? 'error' : 'warning'}`}>
            <strong>{errors.length ? `${plural(errors.length, 'problem')} not fixed` : `${plural(p.issues.length, 'warning')} not fixed`}</strong>
            <ul>
              {p.issues.map((i) => (
                <li key={i.id}>{i.title}</li>
              ))}
            </ul>
            {errors.length > 0 && (
              <label className="sh-check">
                <input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} />I understand these parts may not work together and want to order anyway
              </label>
            )}
          </div>
        )}

        <label className="bp-field">
          Name
          <input required maxLength={100} autoComplete="name" {...field('name')} />
        </label>
        <label className="bp-field">
          Phone / WhatsApp
          <input required minLength={6} maxLength={30} inputMode="tel" autoComplete="tel" {...field('phone')} />
        </label>
        <label className="bp-field">
          Shipping address
          <textarea required minLength={5} maxLength={500} rows={3} autoComplete="street-address" {...field('address')} />
        </label>
        <label className="bp-field">
          Note <small className="ws-muted">(optional)</small>
          <input maxLength={500} {...field('note')} />
        </label>
        {error && <p className="ws-error" role="alert">{error}</p>}
        <p className="ws-muted sh-note">No payment is taken here. We confirm the order with you before it ships.</p>
        <button type="submit" className="btn btn-primary" disabled={busy || (errors.length > 0 && !sure)}>
          {busy ? 'Placing order…' : `Place order · ${rupiah(subtotal + p.shipping)}`}
        </button>
      </form>
    </Modal>
  );
}
