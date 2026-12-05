/**
 * Where an order is on its way to the buyer.
 *
 * There is no warehouse dashboard yet, so the stages are simulated from the order's age (`simulated: true`);
 * a status written to the row ('confirmed', 'packed', 'shipped', 'delivered', 'cancelled') always wins over the clock.
 */
export type Stage = 'placed' | 'confirmed' | 'packed' | 'shipped' | 'delivered' | 'cancelled';

export interface Tracking {
  stage: Stage;
  simulated: boolean;
  steps: { id: Exclude<Stage, 'cancelled'>; label: string; detail: string; at: string | null }[];
  /** Newest first. */
  events: { at: string; text: string; place?: string }[];
  courier: string | null;
  resi: string | null;
  /** Expected delivery day, while still on the way. */
  eta: string | null;
}

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const ORDER: Exclude<Stage, 'cancelled'>[] = ['placed', 'confirmed', 'packed', 'shipped', 'delivered'];
const LABEL: Record<Exclude<Stage, 'cancelled'>, [string, string]> = {
  placed: ['Waiting for confirmation', 'We check the parts are in stock and confirm with you on WhatsApp.'],
  confirmed: ['Confirmed', 'Your order is confirmed and queued for packing.'],
  packed: ['Packed', 'Parts tested, labelled and boxed at the ForgeSpec workshop.'],
  shipped: ['Shipped', 'On its way with the courier.'],
  delivered: ['Delivered', 'The parcel reached your address.'],
};

/** Java gets REG in 3 days; everywhere else takes longer. */
const javaPrefixes = ['31', '32', '33', '34', '35', '36'];

interface OrderLike {
  id: string;
  status: string;
  created_at: string | Date;
  contact: { name?: string; place?: { country?: string; village_id?: string; city?: string; district?: string; province?: string } };
}

export function track(order: OrderLike, now = Date.now()): Tracking {
  const start = new Date(order.created_at).getTime();
  const place = order.contact.place;
  const local = place?.country === 'ID' || !place;
  const java = !!place?.village_id && javaPrefixes.includes(place.village_id.slice(0, 2));
  const transit = local ? (java ? 2 * DAY : 4 * DAY) : 9 * DAY;
  const offsets: Record<Exclude<Stage, 'cancelled'>, number> = {
    placed: 0,
    confirmed: 15 * MIN,
    packed: 4 * HOUR,
    shipped: 1 * DAY,
    delivered: 1 * DAY + transit,
  };
  const iso = (t: number) => new Date(t).toISOString();

  const written = ORDER.indexOf(order.status as Exclude<Stage, 'cancelled'>);
  const clock = ORDER.reduce((n, s, i) => (now - start >= offsets[s] ? i : n), 0);
  const cancelled = order.status === 'cancelled';
  const reached = cancelled ? 0 : Math.max(written, clock);
  const stage: Stage = cancelled ? 'cancelled' : ORDER[reached]!;

  const courier = local ? 'JNE REG' : 'DHL Express';
  const resi = reached >= 3 ? `${local ? 'JN' : 'DH'}${order.id.replace(/[^a-z0-9]/gi, '').slice(-10).toUpperCase().padStart(10, '0')}` : null;
  const where = [place?.district, place?.city].filter(Boolean).join(', ') || 'your area';

  const steps = ORDER.map((id, i) => ({ id, label: LABEL[id][0], detail: LABEL[id][1], at: i <= reached ? iso(start + offsets[id]) : null }));

  const events: Tracking['events'] = [{ at: iso(start), text: 'Order placed' }];
  if (reached >= 1) events.push({ at: iso(start + offsets.confirmed), text: 'Order confirmed with you on WhatsApp' });
  if (reached >= 2) events.push({ at: iso(start + offsets.packed), text: 'Packed and checked at the ForgeSpec workshop', place: 'Bandung' });
  if (reached >= 3) {
    events.push({ at: iso(start + offsets.shipped), text: `Picked up by ${courier}`, place: 'Bandung' });
    const hub = start + offsets.shipped + transit * 0.4;
    if (now >= hub || reached >= 4) events.push({ at: iso(hub), text: 'Arrived at the sorting hub', place: place?.province ?? 'Jakarta' });
    const out = start + offsets.shipped + transit * 0.85;
    if (now >= out || reached >= 4) events.push({ at: iso(out), text: 'Out for delivery with the courier', place: where });
  }
  if (reached >= 4) events.push({ at: iso(start + offsets.delivered), text: `Delivered, received by ${order.contact.name ?? 'you'}`, place: where });
  if (cancelled) events.push({ at: iso(now), text: 'Order cancelled' });
  events.reverse();

  return {
    stage,
    simulated: order.status === 'placed',
    steps,
    events,
    courier: reached >= 3 ? courier : null,
    resi,
    eta: cancelled || reached >= 4 ? null : iso(start + offsets.delivered),
  };
}
