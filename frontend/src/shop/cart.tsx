import { createContext, FormEvent, ReactNode, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useMatch, useNavigate } from 'react-router';
import type { ShopOrder } from '../index';
import { errorText, useSession } from '../workspace/context';
import { WsIcon } from '../workspace/icons';
import { MaxButton, Modal } from '../workspace/Modal';
import { useStored } from '../workspace/useStored';
import { MiniTrack, stageLabel } from './track';
import { AddressDraft, AddressForm, cityName, emptyAddress, toPlace } from './Address';
import { emptyPayment, PaymentChecklist, PaymentDraft, PaymentForm, payReady } from './Payment';

export const SHIPPING = 25_000;
export const rupiah = (v: number) => `Rp ${Math.round(v).toLocaleString('id-ID')}`;
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const day = (iso: string) => {
  const t = Date.parse(iso);
  return Number.isNaN(t) ? '' : new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
};

/** One configured kit waiting in the cart. Kept in this browser, per user. */
export interface CartItem {
  id: string;
  kit_id: string;
  kit_name: string;
  /** The package it started from. */
  package_id: string;
  package_name: string;
  custom: boolean;
  lines: { slot: string; label: string; part_id: string; name: string; qty: number; price: number }[];
  subtotal: number;
  /** Checks it still fails, shown again at checkout. */
  issues: { title: string; severity: 'error' | 'warning' }[];
  added_at: string;
}

type Tab = 'cart' | 'orders';

interface ShopState {
  cart: CartItem[];
  /** Adds, or replaces the item with the same id (after editing it). */
  put: (item: CartItem) => void;
  remove: (ids: string[]) => void;
  orders: ShopOrder[] | null;
  kitNames: Map<string, string>;
  refresh: () => void;
  checkout: (items: CartItem[]) => void;
  drawer: Tab | null;
  openDrawer: (tab: Tab | null) => void;
}

const ShopContext = createContext<ShopState | null>(null);

export function useShop(): ShopState {
  const s = useContext(ShopContext);
  if (!s) throw new Error('useShop needs a ShopProvider');
  return s;
}

export function ShopProvider({ children }: { children: ReactNode }) {
  const { api, user } = useSession();
  const [cart, setCart] = useStored<CartItem[]>(`fs.cart.${user.id}`, []);
  const [orders, setOrders] = useState<ShopOrder[] | null>(null);
  const [kitNames, setKitNames] = useState<Map<string, string>>(new Map());
  const [drawer, setDrawer] = useState<Tab | null>(null);
  const [paying, setPaying] = useState<CartItem[] | null>(null);

  // Loaded when the shop is opened, not with every page of the workspace.
  const refresh = useCallback(() => {
    if (!api.shop) return;
    api.shop.orders().then(setOrders, () => undefined);
    api.shop.kits().then((ks) => setKitNames(new Map(ks.map((k) => [k.id, k.name]))), () => undefined);
  }, [api]);

  const state: ShopState = {
    cart,
    put: (item) => setCart((c) => (c.some((x) => x.id === item.id) ? c.map((x) => (x.id === item.id ? item : x)) : [item, ...c])),
    remove: (ids) => setCart((c) => c.filter((x) => !ids.includes(x.id))),
    orders,
    kitNames,
    refresh,
    checkout: (items) => (setDrawer(null), setPaying(items)),
    drawer,
    openDrawer: (tab) => {
      if (tab) refresh();
      setDrawer(tab);
    },
  };

  return (
    <ShopContext.Provider value={state}>
      {children}
      {drawer && <CartDrawer tab={drawer} />}
      {paying && <Checkout items={paying} onClose={() => setPaying(null)} />}
    </ShopContext.Provider>
  );
}

// ---------------------------------------------------------------------------------------------------------------------

/** A small drawing of the kit, for cards and lists. */
export function KitArt({ kit, size = 40 }: { kit: string; size?: number }) {
  const art: Record<string, ReactNode> = {
    'mini-drone': (
      <>
        <path d="M20 20l24 24M44 20L20 44" />
        <rect x="26" y="26" width="12" height="12" rx="3" />
        {[[16, 16], [48, 16], [16, 48], [48, 48]].map(([x, y]) => (
          <circle key={`${x}${y}`} cx={x} cy={y} r="8" />
        ))}
      </>
    ),
    'line-follower': (
      <>
        <rect x="18" y="16" width="28" height="30" rx="6" />
        <rect x="10" y="22" width="7" height="16" rx="2" />
        <rect x="47" y="22" width="7" height="16" rx="2" />
        <path d="M22 50h20M27 50v-4M32 50v-4M37 50v-4M32 56v6" />
        <circle cx="32" cy="28" r="4" />
      </>
    ),
    'weather-station': (
      <>
        <circle cx="22" cy="20" r="7" />
        <path d="M22 6v4M22 30v4M8 20h4M32 20h4M12 10l3 3M29 27l3 3M32 10l-3 3" />
        <path d="M26 46h24a8 8 0 0 0 0-16 11 11 0 0 0-21-1 8 8 0 0 0-3 17z" />
      </>
    ),
  };
  return (
    <span className="sh-art" style={{ width: size, height: size }} aria-hidden="true">
      <svg viewBox="0 0 64 64">{art[kit] ?? <rect x="14" y="14" width="36" height="36" rx="6" />}</svg>
    </span>
  );
}

// ---------------------------------------------------------------------------------------------------------------------

/** Cart icon in the top bar: hover for a peek at the cart and the latest orders, click for the whole thing. */
export function CartButton() {
  const shop = useShop();
  const [peek, setPeek] = useState(false);
  const timer = useRef(0);
  const { refresh } = shop;
  useEffect(() => refresh(), [refresh]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const show = (e: React.PointerEvent) => {
    if (e.pointerType !== 'mouse') return;
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setPeek(true), 120);
  };
  const hide = () => {
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setPeek(false), 220);
  };
  const count = shop.cart.length;
  const open = (tab: Tab) => (setPeek(false), shop.openDrawer(tab));

  return (
    <div className="ws-pop-wrap sh-cartwrap" onPointerEnter={show} onPointerLeave={hide}>
      <button
        type="button"
        className="ws-iconbtn sh-cartbtn"
        aria-label={count ? `Cart, ${plural(count, 'kit')}` : 'Cart'}
        aria-haspopup="dialog"
        aria-expanded={!!shop.drawer}
        onClick={() => open('cart')}
      >
        <WsIcon name="cart" />
        {count > 0 && <span className="sh-count">{count > 9 ? '9+' : count}</span>}
      </button>
      {peek && !shop.drawer && (
        <div className="ws-pop sh-peek" role="region" aria-label="Cart preview">
          <section>
            <h3>
              In your cart <span>{count || ''}</span>
            </h3>
            {count ? (
              <ul>
                {shop.cart.slice(0, 3).map((c) => (
                  <li key={c.id}>
                    <KitArt kit={c.kit_id} size={38} />
                    <span>
                      <strong>{c.kit_name}</strong>
                      <small>{c.custom ? `${c.package_name}, customised` : c.package_name}</small>
                    </span>
                    <b>{rupiah(c.subtotal)}</b>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="sh-peek-empty">Your cart is empty.</p>
            )}
            {count > 3 && <p className="sh-peek-more">and {plural(count - 3, 'more kit')}</p>}
          </section>
          <section>
            <h3>
              Ordered <span>{shop.orders?.length || ''}</span>
            </h3>
            {shop.orders?.length ? (
              <ul>
                {shop.orders.slice(0, 3).map((o) => (
                  <li key={o.id}>
                    <KitArt kit={o.kit_id} size={38} />
                    <span>
                      <strong>
                        <span className="mono">#{o.number}</span> {shop.kitNames.get(o.kit_id) ?? o.kit_id}
                      </strong>
                      <small className="sh-st">{stageLabel(o)}</small>
                    </span>
                    <b>{rupiah(o.total)}</b>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="sh-peek-empty">Nothing ordered yet.</p>
            )}
          </section>
          <footer>
            <button type="button" className="btn ws-sm" onClick={() => open('orders')}>
              My orders
            </button>
            <button type="button" className="btn btn-primary ws-sm" onClick={() => open('cart')}>
              View cart
            </button>
          </footer>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------------

function CartDrawer({ tab }: { tab: Tab }) {
  const shop = useShop();
  const navigate = useNavigate();
  const slug = useMatch('/projects/:slug/*')?.params.slug;
  const base = slug ? `/projects/${slug}` : '';
  const [picked, setPicked] = useState<Set<string>>(() => new Set(shop.cart.map((c) => c.id)));
  const [openRow, setOpenRow] = useState<string | null>(null);
  const [max, setMax] = useState(false);
  const close = () => shop.openDrawer(null);

  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });

  const chosen = shop.cart.filter((c) => picked.has(c.id));
  const total = chosen.reduce((s, c) => s + c.subtotal, 0);
  const all = shop.cart.length > 0 && chosen.length === shop.cart.length;
  const toggle = (id: string) => setPicked((p) => (p.has(id) ? new Set([...p].filter((x) => x !== id)) : new Set([...p, id])));

  return (
    <div className="sh-drawer-wrap">
      <div className="sh-scrim" onClick={close} aria-hidden="true" />
      <aside className={`sh-drawer${max ? ' is-max' : ''}`} role="dialog" aria-modal="true" aria-label="Cart and orders">
        <header>
          <div className="sh-dtabs" role="tablist" aria-label="Cart and orders">
            <button type="button" role="tab" aria-selected={tab === 'cart'} onClick={() => shop.openDrawer('cart')}>
              Cart <span>{shop.cart.length}</span>
            </button>
            <button type="button" role="tab" aria-selected={tab === 'orders'} onClick={() => shop.openDrawer('orders')}>
              My orders <span>{shop.orders?.length ?? ''}</span>
            </button>
          </div>
          <MaxButton max={max} onToggle={() => setMax(!max)} what="cart" />
          <button type="button" className="ws-iconbtn" aria-label="Close cart" onClick={close}>
            <WsIcon name="close" />
          </button>
        </header>

        {tab === 'cart' ? (
          <>
            <div className="sh-dbody">
              {shop.cart.length ? (
                <>
                  <label className="sh-all">
                    <input type="checkbox" checked={all} onChange={() => setPicked(all ? new Set() : new Set(shop.cart.map((c) => c.id)))} />
                    Select all ({shop.cart.length})
                  </label>
                  <ul className="sh-items">
                    {shop.cart.map((c) => {
                      const errs = c.issues.filter((i) => i.severity === 'error').length;
                      const expanded = openRow === c.id;
                      return (
                        <li key={c.id} className={picked.has(c.id) ? 'is-picked' : ''}>
                          <div className="sh-item">
                            <input type="checkbox" aria-label={`Select ${c.kit_name}`} checked={picked.has(c.id)} onChange={() => toggle(c.id)} />
                            <KitArt kit={c.kit_id} size={56} />
                            <div className="sh-item-main">
                              <strong>{c.kit_name}</strong>
                              <span className="sh-variant">
                                {c.package_name}
                                {c.custom && ', customised'}
                              </span>
                              {c.issues.length > 0 && (
                                <span className={`sh-flag is-${errs ? 'error' : 'warning'}`}>{errs ? plural(errs, 'problem') : plural(c.issues.length, 'warning')}</span>
                              )}
                              <button type="button" className="ws-link" aria-expanded={expanded} onClick={() => setOpenRow(expanded ? null : c.id)}>
                                {expanded ? 'Hide parts' : `Show ${plural(c.lines.reduce((s, l) => s + l.qty, 0), 'part')}`}
                              </button>
                            </div>
                            <div className="sh-item-side">
                              <b>{rupiah(c.subtotal)}</b>
                              <span>
                                <button type="button" className="ws-link" onClick={() => (close(), navigate(`${base}/shop/${c.kit_id}`, { state: { edit: c } }))}>
                                  Edit
                                </button>
                                <button type="button" className="ws-link sh-del" aria-label={`Remove ${c.kit_name} from the cart`} onClick={() => shop.remove([c.id])}>
                                  Remove
                                </button>
                              </span>
                            </div>
                          </div>
                          {expanded && <Lines lines={c.lines} />}
                        </li>
                      );
                    })}
                  </ul>
                </>
              ) : (
                <div className="sh-empty">
                  <WsIcon name="cart" />
                  <p>Your cart is empty.</p>
                  <button type="button" className="btn ws-sm" onClick={() => (close(), navigate(`${base}/shop`))}>
                    Browse kits
                  </button>
                </div>
              )}
            </div>
            {shop.cart.length > 0 && (
              <footer className="sh-dfoot">
                <span>
                  Total ({plural(chosen.length, 'kit')})
                  <b>{rupiah(total)}</b>
                  <small>+ shipping {rupiah(SHIPPING)} per kit</small>
                </span>
                <button type="button" className="btn btn-primary" disabled={!chosen.length} onClick={() => shop.checkout(chosen)}>
                  Checkout ({chosen.length})
                </button>
              </footer>
            )}
          </>
        ) : (
          <div className="sh-dbody">
            {shop.orders === null ? (
              <p className="ws-muted">Loading orders…</p>
            ) : shop.orders.length ? (
              <ul className="sh-items">
                {shop.orders.map((o) => {
                  const expanded = openRow === o.id;
                  const shown = expanded ? o.lines : o.lines.slice(0, 3);
                  return (
                    <li key={o.id} className="sh-order">
                      <header>
                        <span className="mono">Order #{o.number}</span>
                        <span className="sh-st">{stageLabel(o)}</span>
                      </header>
                      <div className="sh-item">
                        <KitArt kit={o.kit_id} size={56} />
                        <div className="sh-item-main">
                          <strong>{shop.kitNames.get(o.kit_id) ?? o.kit_id}</strong>
                          <span className="sh-variant">Placed {day(o.created_at)}</span>
                          <MiniTrack order={o} />
                        </div>
                        <button type="button" className="btn btn-primary ws-sm" onClick={() => (close(), navigate(`${base}/shop/orders/${o.id}`))}>
                          Track order
                        </button>
                      </div>
                      <Lines lines={shown} />
                      {o.lines.length > 3 && (
                        <button type="button" className="ws-link" aria-expanded={expanded} onClick={() => setOpenRow(expanded ? null : o.id)}>
                          {expanded ? 'Show less' : `Show all ${o.lines.length} lines`}
                        </button>
                      )}
                      <footer>
                        <span className="ws-muted">incl. shipping {rupiah(o.shipping)}</span>
                        <span>
                          Order total <b>{rupiah(o.total)}</b>
                        </span>
                      </footer>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <div className="sh-empty">
                <WsIcon name="cart" />
                <p>No orders yet. Kits you check out show up here.</p>
              </div>
            )}
          </div>
        )}
      </aside>
    </div>
  );
}

function Lines({ lines }: { lines: { slot: string; name: string; qty: number; price: number }[] }) {
  return (
    <ul className="sh-plines">
      {lines.map((l) => (
        <li key={l.slot}>
          <span>
            <em>{l.qty}×</em> {l.name}
          </span>
          <b>{rupiah(l.price * l.qty)}</b>
        </li>
      ))}
    </ul>
  );
}

// ---------------------------------------------------------------------------------------------------------------------

/** Checkout in two pages: where it goes, then how it is paid. One form for one or more kits; each kit becomes its own order. */
function Checkout({ items, onClose }: { items: CartItem[]; onClose: () => void }) {
  const { api, user } = useSession();
  const shop = useShop();
  const navigate = useNavigate();
  const slug = useMatch('/projects/:slug/*')?.params.slug;
  const [step, setStep] = useState<'delivery' | 'payment'>('delivery');
  const [form, setForm] = useState({ name: user.name ?? '', phone: '', note: '' });
  const [saved, setSaved] = useStored<AddressDraft>(`fs.address.${user.id}`, emptyAddress());
  const [addr, setAddr] = useState<AddressDraft>(() => ({ ...emptyAddress(), ...saved }));
  // Payment details stay in memory only: they are never stored.
  const [pay, setPay] = useState<PaymentDraft>(emptyPayment);
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState<ShopOrder[] | null>(null);
  const place = toPlace(addr);
  const top = useRef<HTMLDivElement>(null);

  const subtotal = items.reduce((s, c) => s + c.subtotal, 0);
  const shipping = SHIPPING * items.length;
  const issues = items.flatMap((c) => c.issues.map((i) => ({ ...i, kit: c.kit_name })));
  const errors = issues.filter((i) => i.severity === 'error');
  const parts = items.reduce((n, c) => n + c.lines.reduce((m, l) => m + l.qty, 0), 0);
  const blocked = errors.length > 0 && !sure;

  const go = (to: 'delivery' | 'payment') => {
    setStep(to);
    setError('');
    top.current?.closest('.ws-modal-body')?.scrollTo?.({ top: 0 });
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (step === 'delivery') {
      if (!place) return setError('Finish the shipping address first.');
      setSaved(addr);
      return go('payment');
    }
    if (!place || !payReady(pay)) return;
    setBusy(true);
    setError('');
    const contact = { name: form.name, phone: form.phone, place, ...(form.note.trim() ? { note: form.note } : {}) };
    const placed: ShopOrder[] = [];
    try {
      for (const c of items) {
        placed.push(
          await api.shop.order({
            kit_id: c.kit_id,
            package_id: c.custom ? null : c.package_id,
            lines: c.lines.map((l) => ({ slot: l.slot, part_id: l.part_id, qty: l.qty })),
            contact,
            acknowledged: c.issues.map((i) => i.title),
          }),
        );
        shop.remove([c.id]);
      }
      setDone(placed);
    } catch (err) {
      setError(errorText(err));
      if (placed.length) setDone(placed);
    } finally {
      setBusy(false);
      shop.refresh();
    }
  };

  if (done)
    return (
      <Modal title={done.length === 1 ? 'Order placed' : 'Orders placed'} onClose={onClose}>
        <div className="sh-done">
          <span className="sh-done-ico" aria-hidden="true">✓</span>
          <p>
            {done.length === 1 ? 'Order' : 'Orders'} <b className="mono">{done.map((o) => `#${o.number}`).join(', ')}</b> placed, {rupiah(done.reduce((s, o) => s + o.total, 0))} with shipping.
          </p>
          {error && <p className="ws-error" role="alert">Some kits were not ordered: {error} They are still in your cart.</p>}
          <p className="ws-muted">We will contact you on {form.phone} to confirm before anything ships.</p>
          <span className="bp-row">
            <button type="button" className="btn btn-primary ws-sm" onClick={() => (onClose(), navigate(`${slug ? `/projects/${slug}` : ''}/shop/orders/${done[0]!.id}`))}>
              {done.length === 1 ? 'Track this order' : `Track #${done[0]!.number}`}
            </button>
            <button type="button" className="btn ws-sm" onClick={() => (onClose(), shop.openDrawer('orders'))}>
              See my orders
            </button>
            <button type="button" className="btn ws-sm" onClick={onClose}>
              Keep shopping
            </button>
          </span>
        </div>
      </Modal>
    );

  const field = (k: keyof typeof form) => ({ value: form[k], onChange: (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value }) });
  const where = place ? [addr.street, addr.village?.name ?? addr.cityText, addr.city ? cityName(addr.city) : '', addr.postal].filter(Boolean).join(', ') : '';

  return (
    <Modal title="Checkout" onClose={onClose} wide>
      <form className="sh-form sh-co" onSubmit={submit} noValidate={step === 'payment'}>
        <div className="sh-co-cart" ref={top}>
          <button type="button" className="sh-co-back" onClick={onClose}>
            <WsIcon name="back" /> Keep shopping
          </button>
          <div>
            <h3 className="sh-co-title">Your order</h3>
            <p className="sh-co-sub">
              {plural(items.length, 'kit')}, {plural(parts, 'part')}
            </p>
          </div>
          <ul className="sh-co-items">
            {items.map((c) => (
              <li key={c.id}>
                <KitArt kit={c.kit_id} size={52} />
                <span className="sh-co-name">
                  <strong>{c.kit_name}</strong>
                  <small>
                    {c.package_name}
                    {c.custom && ', customised'}
                  </small>
                </span>
                <b>{rupiah(c.subtotal)}</b>
                <details>
                  <summary>Show {plural(c.lines.reduce((n, l) => n + l.qty, 0), 'part')}</summary>
                  <Lines lines={c.lines} />
                </details>
              </li>
            ))}
          </ul>

          {issues.length > 0 && (
            <div className={`sh-warnbox is-${errors.length ? 'error' : 'warning'}`}>
              <strong>{errors.length ? `${plural(errors.length, 'problem')} not fixed` : `${plural(issues.length, 'warning')} not fixed`}</strong>
              <ul>
                {issues.map((i, n) => (
                  <li key={n}>
                    {items.length > 1 && `${i.kit}: `}
                    {i.title}
                  </li>
                ))}
              </ul>
              {errors.length > 0 && (
                <label className="sh-check">
                  <input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} />I understand these parts may not work together and want to order anyway
                </label>
              )}
            </div>
          )}
        </div>

        <div className="sh-co-panel">
          <ol className="sh-costeps" aria-label="Checkout steps">
            <li className={step === 'delivery' ? 'is-now' : 'is-done'} aria-current={step === 'delivery' ? 'step' : undefined}>
              <span>{step === 'delivery' ? '1' : <WsIcon name="check" />}</span> Delivery
            </li>
            <li className={step === 'payment' ? 'is-now' : ''} aria-current={step === 'payment' ? 'step' : undefined}>
              <span>2</span> Payment
            </li>
          </ol>

          {step === 'delivery' ? (
            <>
              <h3 className="sh-co-h">Delivery details</h3>
              <div className="sh-addr-grid">
                <label className="sh-field">
                  Recipient name
                  <input required maxLength={100} autoComplete="name" {...field('name')} />
                </label>
                <label className="sh-field">
                  Phone / WhatsApp
                  <input required minLength={6} maxLength={30} inputMode="tel" autoComplete="tel" {...field('phone')} />
                </label>
              </div>
              <AddressForm value={addr} onChange={setAddr} />
              <label className="sh-field">
                <span>
                  Note for us <small className="ws-muted">(optional)</small>
                </span>
                <input maxLength={500} {...field('note')} />
              </label>
            </>
          ) : (
            <>
              <div className="sh-co-sum">
                <WsIcon name="pin" />
                <span>
                  <strong>{form.name}</strong>
                  <small>{form.phone}</small>
                  <small>{where}</small>
                </span>
                <button type="button" className="ws-link" onClick={() => go('delivery')}>
                  Change
                </button>
              </div>
              <PaymentForm value={pay} onChange={setPay} recipient={form.name} phone={form.phone} />
            </>
          )}

          <dl className="sh-money">
            <dt>Subtotal</dt>
            <dd>{rupiah(subtotal)}</dd>
            <dt>Shipping{items.length > 1 ? ` (${items.length} parcels)` : ''}</dt>
            <dd>{rupiah(shipping)}</dd>
            <dt className="sh-total">Total</dt>
            <dd className="sh-total">{rupiah(subtotal + shipping)}</dd>
          </dl>

          {step === 'payment' && <PaymentChecklist value={pay} onChange={setPay} />}
          {error && <p className="ws-error" role="alert">{error}</p>}
          {step === 'delivery' ? (
            <>
              <p className="sh-hint">No payment is taken on this page. You choose how to pay next.</p>
              <button type="submit" className="btn btn-primary sh-co-go" disabled={blocked}>
                Continue to payment
              </button>
            </>
          ) : (
            <>
              <button type="submit" className="btn btn-primary sh-co-go" disabled={busy || blocked || !payReady(pay)}>
                {busy ? 'Placing order…' : `Place order · ${rupiah(subtotal + shipping)}`}
              </button>
              <button type="button" className="btn sh-co-alt" onClick={() => go('delivery')}>
                Back to delivery
              </button>
            </>
          )}
        </div>
      </form>
    </Modal>
  );
}
