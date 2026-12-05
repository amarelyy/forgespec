import type { ShopOrder } from '../index';

export const stageLabel = (o: ShopOrder) =>
  o.tracking?.stage === 'cancelled' ? 'Cancelled' : (o.tracking?.steps.find((s) => s.id === o.tracking.stage)?.label ?? 'Waiting for confirmation');

/** How far along an order is, 0..1, for the small bars in the cart. */
export const progressOf = (o: ShopOrder) => {
  const steps = o.tracking?.steps ?? [];
  const n = steps.findIndex((s) => s.id === o.tracking?.stage);
  return steps.length > 1 && n >= 0 ? n / (steps.length - 1) : 0;
};

/** A thin progress bar with the stage name, for order rows. */
export function MiniTrack({ order }: { order: ShopOrder }) {
  const cancelled = order.tracking?.stage === 'cancelled';
  return (
    <span className={`sh-mini${cancelled ? ' is-cancelled' : ''}`}>
      <span className="sh-mini-bar" aria-hidden="true">
        <span style={{ width: `${Math.max(progressOf(order) * 100, 4)}%` }} />
      </span>
      <span className="sh-mini-label">{stageLabel(order)}</span>
    </span>
  );
}
