import { useEffect, useMemo, useRef, useState } from 'react';
import type { ShopKit as Kit, ShopPart } from '../index';
import { WsIcon } from '../workspace/icons';
import { MaxButton } from '../workspace/Modal';
import { KitArt, plural, rupiah, SHIPPING } from './cart';
import { checkCart } from './checks';
import { fromPackage, Picks, priceOf, samePicks, toCart } from './picks';

interface Column {
  key: string;
  /** The package it started from, or null for the buyer's own kit. */
  pkg: string | null;
  title: string;
  badge?: string;
  start: Picks;
  picks: Picks;
}

const MAX = 4;
let seq = 0;

/**
 * A big side-by-side view of a kit's packages (and the buyer's own version of it).
 * Every cell is a dropdown, so you can try a part in one column and watch price, performance and checks change.
 */
export function Compare({
  kit,
  parts,
  mine,
  minePkg,
  onUse,
  onClose,
}: {
  kit: Kit;
  parts: Map<string, ShopPart>;
  /** The kit as it stands on the page, shown first when it differs from every package. */
  mine: Picks;
  minePkg: string;
  onUse: (picks: Picks, pkg: string, custom: boolean) => void;
  onClose: () => void;
}) {
  const [cols, setCols] = useState<Column[]>(() => {
    const pkgs: Column[] = kit.packages.map((p) => {
      const picks = fromPackage(kit, p.id);
      return { key: p.id, pkg: p.id, title: p.name, badge: p.badge, start: picks, picks };
    });
    const custom = !pkgs.some((c) => samePicks(c.picks, mine));
    return (custom ? [{ key: 'mine', pkg: null, title: 'Your kit', start: mine, picks: mine }, ...pkgs] : pkgs).slice(0, MAX);
  });
  const [onlyDiff, setOnlyDiff] = useState(false);
  const [max, setMax] = useState(false);
  /** Scrolled past the cards: they shrink to a slim bar so the rows keep the room. */
  const [slim, setSlim] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    ref.current?.focus();
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onClose]);

  const results = useMemo(() => cols.map((c) => checkCart(kit, toCart(kit, parts, c.picks))), [cols, kit, parts]);
  const statLabels = [...new Set(results.flatMap((r) => r.stats.map((s) => s.label)))];
  const cheapest = Math.min(...cols.map((c) => priceOf(parts, c.picks)));

  const setPick = (key: string, slot: string, value: string) =>
    setCols((cs) =>
      cs.map((c) => (c.key !== key ? c : { ...c, picks: { ...c.picks, [slot]: value ? { ...c.picks[slot]!, part: value, off: false } : { ...c.picks[slot]!, off: true } } })),
    );
  const setQty = (key: string, slot: string, qty: number) =>
    setCols((cs) => cs.map((c) => (c.key !== key ? c : { ...c, picks: { ...c.picks, [slot]: { ...c.picks[slot]!, qty } } })));
  const reset = (key: string) => setCols((cs) => cs.map((c) => (c.key === key ? { ...c, picks: c.start } : c)));
  const drop = (key: string) => setCols((cs) => cs.filter((c) => c.key !== key));
  const addCol = (pkgId: string) => {
    const p = kit.packages.find((x) => x.id === pkgId)!;
    const picks = fromPackage(kit, p.id);
    setCols((cs) => [...cs, { key: `${p.id}-${++seq}`, pkg: p.id, title: p.name, badge: p.badge, start: picks, picks }]);
  };

  /** A row differs when not every column has the same thing in it. */
  const differs = (slot: string) => {
    const ids = cols.map((c) => (c.picks[slot]!.off ? '' : `${c.picks[slot]!.part}×${c.picks[slot]!.qty}`));
    return new Set(ids).size > 1;
  };
  const slots = kit.slots.filter((s) => !onlyDiff || differs(s.id));
  const grid = { gridTemplateColumns: `repeat(${cols.length}, minmax(250px, 1fr))`, ['--cols' as string]: cols.length };

  return (
    <div className="cmp-wrap">
      <div className="sh-scrim" onClick={onClose} aria-hidden="true" />
      <div className={`cmp${max ? ' is-max' : ''}`} role="dialog" aria-modal="true" aria-labelledby="cmp-title" tabIndex={-1} ref={ref}>
        <header className="cmp-head">
          <div>
            <h2 id="cmp-title">Compare {kit.name} packages</h2>
            <p>Change any part in a column to see what it does to the price, the performance and the checks. Nothing changes on the page until you pick “Use this”.</p>
          </div>
          <MaxButton max={max} onToggle={() => setMax(!max)} what="comparison" />
          <button type="button" className="ws-iconbtn" aria-label="Close comparison" onClick={onClose}>
            <WsIcon name="close" />
          </button>
        </header>
        <div className="cmp-tools">
          <label className="cmp-diff">
            <input type="checkbox" checked={onlyDiff} onChange={(e) => setOnlyDiff(e.target.checked)} />
            Only show differences
          </label>
          {cols.length < MAX && (
            <select className="cmp-add" aria-label="Add a column" value="" onChange={(e) => e.target.value && addCol(e.target.value)}>
              <option value="">+ Add a column…</option>
              {kit.packages.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="cmp-body" onScroll={(e) => {
            const at = e.currentTarget.scrollTop;
            setSlim((was) => (was ? at > 120 : at > 320));
          }}>
          <div className={`cmp-grid${slim ? ' is-slim' : ''}`} role="group" aria-label="Packages side by side" style={grid}>
            {/* One card per package: what it is, what it costs, and the way to pick it. */}
            {cols.map((c, n) => {
              const total = priceOf(parts, c.picks);
              const edited = !samePicks(c.picks, c.start);
              return (
                <div key={c.key} className={`cmp-colhead${c.pkg === null ? ' is-mine' : ''}`} aria-label={c.title}>
                  {cols.length > 2 && (
                    <button type="button" className="ws-iconbtn cmp-x" aria-label={`Remove the ${c.title} column`} onClick={() => drop(c.key)}>
                      <WsIcon name="close" />
                    </button>
                  )}
                  <span className="cmp-art">
                    <KitArt kit={kit.id} size={84} />
                  </span>
                  <strong className="cmp-name">{c.title}</strong>
                  <span className="cmp-tags">
                    {c.badge && <span className="sh-house">{c.badge}</span>}
                    {edited && <span className="cmp-edited">Changed</span>}
                    {total === cheapest && cols.length > 1 && <span className="cmp-best">Cheapest</span>}
                  </span>
                  <span className="cmp-price">
                    <small>From</small>
                    <b>{rupiah(total)}</b>
                  </span>
                  <span className="cmp-acts">
                    <button type="button" className="btn btn-primary" onClick={() => onUse(c.picks, c.pkg ?? minePkg, c.pkg === null || edited)}>
                      Use this
                    </button>
                    {edited && (
                      <button type="button" className="ws-link" onClick={() => reset(c.key)}>
                        Reset
                      </button>
                    )}
                  </span>
                  {n === 0 && cols.length > 1 && <span className="cmp-base">Others are compared to this one</span>}
                </div>
              );
            })}

            <h3 className="cmp-section">Parts</h3>
            {slots.map((s) => {
              const diff = differs(s.id);
              return (
                <div key={s.id} className={`cmp-row${diff ? ' is-diff' : ''}`}>
                  <div className="cmp-label">
                    {s.label}
                    {!s.required && <small>optional</small>}
                    {diff && <em>differs</em>}
                  </div>
                  {cols.map((c, n) => {
                    const pick = c.picks[s.id]!;
                    const part = parts.get(pick.part)!;
                    const base = cols[0]!.picks[s.id]!;
                    const changed = n > 0 && (base.off !== pick.off || (!pick.off && (base.part !== pick.part || base.qty !== pick.qty)));
                    const flagged = results[n]!.issues.find((i) => i.slots.includes(s.id));
                    return (
                      <div key={c.key} className={`cmp-cell${changed ? ' is-changed' : ''}${flagged ? ` is-${flagged.severity}` : ''}`}>
                        <select aria-label={`${s.label} in ${c.title}`} value={pick.off ? '' : pick.part} onChange={(e) => setPick(c.key, s.id, e.target.value)}>
                          <option value="">— None —</option>
                          {s.options.map((id) => (
                            <option key={id} value={id}>
                              {parts.get(id)!.name}
                            </option>
                          ))}
                        </select>
                        {pick.off ? (
                          <span className="cmp-none">Not included</span>
                        ) : (
                          <span className="cmp-meta">
                            <span className="cmp-qty">
                              <button type="button" aria-label={`One less ${s.label} in ${c.title}`} disabled={pick.qty <= 1} onClick={() => setQty(c.key, s.id, pick.qty - 1)}>
                                −
                              </button>
                              <span>{pick.qty}×</span>
                              <button type="button" aria-label={`One more ${s.label} in ${c.title}`} disabled={pick.qty >= 20} onClick={() => setQty(c.key, s.id, pick.qty + 1)}>
                                +
                              </button>
                            </span>
                            <b>{rupiah(part.price * pick.qty)}</b>
                          </span>
                        )}
                        {!pick.off && part.house && <span className="sh-house">ForgeSpec-made</span>}
                        {flagged && <span className={`cmp-flag is-${flagged.severity}`}>{flagged.title}</span>}
                      </div>
                    );
                  })}
                </div>
              );
            })}
            {!slots.length && (
              <div className="cmp-same">
                <span>Every column has the same parts.</span>
              </div>
            )}

            <h3 className="cmp-section">Price</h3>
            <div className="cmp-row">
              <div className="cmp-label">Total with shipping</div>
              {cols.map((c) => {
                const total = priceOf(parts, c.picks);
                const delta = total - priceOf(parts, cols[0]!.picks);
                return (
                  <div key={c.key} className="cmp-cell cmp-big">
                    <b className="cmp-total">{rupiah(total + SHIPPING)}</b>
                    {c !== cols[0] && delta !== 0 && <span className={`cmp-delta ${delta > 0 ? 'is-up' : 'is-down'}`}>{`${delta > 0 ? '+' : '−'}${rupiah(Math.abs(delta))}`}</span>}
                  </div>
                );
              })}
            </div>

            {statLabels.length > 0 && <h3 className="cmp-section">Performance</h3>}
            {statLabels.map((label) => (
              <div key={label} className="cmp-row">
                <div className="cmp-label">{label}</div>
                {results.map((r, n) => {
                  const st = r.stats.find((x) => x.label === label);
                  return (
                    <div key={cols[n]!.key} className={`cmp-cell cmp-big cmp-stat${st?.tone ? ` is-${st.tone}` : ''}`}>
                      {st?.value ?? '—'}
                    </div>
                  );
                })}
              </div>
            ))}

            <h3 className="cmp-section">Checks</h3>
            <div className="cmp-row">
              <div className="cmp-label">Do the parts work together?</div>
              {results.map((r, n) => (
                <div key={cols[n]!.key} className="cmp-cell">
                  {r.issues.length ? (
                    <ul className="cmp-issues">
                      {r.issues.map((i) => (
                        <li key={i.id} className={`is-${i.severity}`}>
                          {i.title}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <span className="cmp-ok">
                      <WsIcon name="check" /> All clear
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
        <footer className="cmp-foot">
          <span>
            {plural(cols.length, 'column')} · rows that differ between columns are marked, and a part that fails a check is flagged under it
          </span>
          <button type="button" className="btn ws-sm" onClick={onClose}>
            Close
          </button>
        </footer>
      </div>
    </div>
  );
}
