import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import type { ShopOrder, ShopStage } from '../index';
import { errorText, useSession } from '../workspace/context';
import { WsIcon, WsIconName } from '../workspace/icons';
import { KitArt, rupiah, useShop } from './cart';
import { stageLabel } from './track';

const ICON: Record<Exclude<ShopStage, 'cancelled'>, WsIconName> = {
  placed: 'history',
  confirmed: 'check',
  packed: 'box',
  shipped: 'truck',
  delivered: 'pin',
};

const when = (iso: string | null, withTime = true) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString(undefined, withTime ? { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' } : { weekday: 'short', day: 'numeric', month: 'short' });
};

/** One order: where it is on its way, the courier log, the address and what is in the box. */
export function ShopOrderPage() {
  const { id = '' } = useParams();
  const { api } = useSession();
  const shop = useShop();
  const [order, setOrder] = useState<ShopOrder | null>(null);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  const load = useCallback(() => {
    api.shop.orderById(id).then(
      (o) => (setOrder(o), setError('')),
      (e) => setError(errorText(e)),
    );
  }, [api, id]);
  useEffect(() => {
    load();
    // The stage moves on its own; look again every minute while the page is open.
    const t = window.setInterval(load, 60_000);
    return () => window.clearInterval(t);
  }, [load]);
  useEffect(() => shop.refresh(), [shop.refresh]);

  if (error && !order)
    return (
      <section className="ws-page sh-page sh-trackpage">
        <nav className="sh-crumbs" aria-label="Breadcrumb">
          <Link to="../.." relative="path">
            Shop
          </Link>
        </nav>
        <p className="ws-error" role="alert">
          {error}
        </p>
      </section>
    );
  if (!order)
    return (
      <section className="ws-page sh-page sh-trackpage">
        <p className="ws-muted">Loading order…</p>
      </section>
    );

  const t = order.tracking;
  const cancelled = t.stage === 'cancelled';
  const reached = t.steps.findIndex((s) => s.id === t.stage);
  const kitName = shop.kitNames.get(order.kit_id) ?? order.kit_id;
  const place = order.contact.place;

  return (
    <section className="ws-page sh-page sh-trackpage">
      <nav className="sh-crumbs" aria-label="Breadcrumb">
        <Link to="../.." relative="path">
          Shop
        </Link>
        <span aria-hidden="true">/</span>
        <button type="button" className="ws-link" onClick={() => shop.openDrawer('orders')}>
          My orders
        </button>
        <span aria-hidden="true">/</span>
        <span>Order #{order.number}</span>
      </nav>

      <header className="sh-trackhead">
        <KitArt kit={order.kit_id} size={64} />
        <div>
          <span className="sh-eyebrow">
            Order <span className="mono">#{order.number}</span> · placed {when(order.created_at)}
          </span>
          <h1>{kitName}</h1>
          <p className={`sh-stage is-${t.stage}`}>
            {stageLabel(order)}
            {t.eta && <span> · arrives by {when(t.eta, false)}</span>}
          </p>
        </div>
        <button type="button" className="btn ws-sm" onClick={() => shop.openDrawer('orders')}>
          All my orders
        </button>
      </header>

      {cancelled ? (
        <p className="sh-cancelled" role="status">
          This order was cancelled. Nothing will ship.
        </p>
      ) : (
        <ol className="sh-steps" aria-label="Delivery progress" style={{ ['--done' as string]: reached / (t.steps.length - 1) }}>
          {t.steps.map((s, n) => {
            const state = n < reached ? 'done' : n === reached ? 'now' : 'todo';
            return (
              <li key={s.id} className={`is-${state}`} aria-current={state === 'now' ? 'step' : undefined}>
                <span className="sh-step-dot" aria-hidden="true">
                  <WsIcon name={state === 'done' ? 'check' : ICON[s.id]} />
                </span>
                <strong>{s.label}</strong>
                <small>{s.at ? when(s.at) : n === t.steps.length - 1 && t.eta ? `Expected ${when(t.eta, false)}` : 'Not yet'}</small>
                {state === 'now' && <span className="sh-step-detail">{s.detail}</span>}
              </li>
            );
          })}
        </ol>
      )}
      {t.simulated && !cancelled && <p className="sh-simnote">Status moves automatically for now, until the warehouse dashboard is connected.</p>}

      <div className="sh-trackgrid">
        <section className="sh-box" aria-labelledby="trk-log">
          <h2 id="trk-log">Shipment history</h2>
          {t.courier && (
            <div className="sh-courier">
              <WsIcon name="truck" />
              <span>
                <strong>{t.courier}</strong>
                <span className="mono">{t.resi}</span>
              </span>
              <button
                type="button"
                className="btn ws-sm"
                onClick={() => {
                  void navigator.clipboard?.writeText(t.resi ?? '');
                  setCopied(true);
                  window.setTimeout(() => setCopied(false), 1500);
                }}
              >
                {copied ? 'Copied' : 'Copy tracking number'}
              </button>
            </div>
          )}
          <ol className="sh-log">
            {t.events.map((e, n) => (
              <li key={n} className={n === 0 ? 'is-latest' : ''}>
                <time dateTime={e.at}>{when(e.at)}</time>
                <span>
                  {e.text}
                  {e.place && <small>{e.place}</small>}
                </span>
              </li>
            ))}
          </ol>
        </section>

        <div className="sh-trackside">
          <section className="sh-box" aria-labelledby="trk-addr">
            <h2 id="trk-addr">Delivery address</h2>
            <p className="sh-addrcard">
              <strong>{order.contact.name}</strong>
              <span>{order.contact.phone}</span>
              {place ? (
                <>
                  <span>
                    {place.street}
                    {place.detail && `, ${place.detail}`}
                  </span>
                  {place.country === 'ID' ? (
                    <>
                      <span>
                        {place.village}, Kec. {place.district}
                      </span>
                      <span>
                        {place.city}, {place.province} {place.postal_code}
                      </span>
                    </>
                  ) : (
                    <span>{order.contact.address}</span>
                  )}
                </>
              ) : (
                <span>{order.contact.address}</span>
              )}
            </p>
            {order.contact.note && <p className="ws-muted">Note: {order.contact.note}</p>}
          </section>

          <section className="sh-box" aria-labelledby="trk-items">
            <h2 id="trk-items">In the box</h2>
            <ul className="sh-plines">
              {order.lines.map((l) => (
                <li key={l.slot}>
                  <span>
                    <em>{l.qty}×</em> {l.name}
                  </span>
                  <b>{rupiah(l.price * l.qty)}</b>
                </li>
              ))}
            </ul>
            <dl className="sh-money">
              <dt>Parts</dt>
              <dd>{rupiah(order.subtotal)}</dd>
              <dt>Shipping</dt>
              <dd>{rupiah(order.shipping)}</dd>
              <dt className="sh-total">Total</dt>
              <dd className="sh-total">{rupiah(order.total)}</dd>
            </dl>
            {order.acknowledged.length > 0 && (
              <div className="sh-warnbox is-warning">
                <strong>Ordered with known issues</strong>
                <ul>
                  {order.acknowledged.map((a) => (
                    <li key={a}>{a}</li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        </div>
      </div>
    </section>
  );
}
