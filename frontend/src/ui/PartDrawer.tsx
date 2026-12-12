import { RefObject, useEffect, useRef, useState } from 'react';
import { CATEGORIES } from './catalog';
import { PartArt } from './PartArt';
import { Icon } from './Sprite';
import { useLibraryResults } from './useLibraryResults';
import type { useSearch } from './useSearch';

interface Props {
  /** Where "Browse parts as guest" puts the keyboard focus: the parts list. */
  inputRef: RefObject<HTMLDivElement | null>;
  search: ReturnType<typeof useSearch>;
  signedIn: boolean;
  /** A part picked elsewhere on the page (the parts strip) to open here; `n` changes on every request. */
  request?: { q: string; n: number };
  /** Opens the workspace, on the chosen part when there is one (guests sign in first). */
  onOpenWorkspace?: (mpn: string | null) => void;
  title?: string;
}

const SCROLL_PX_PER_S = 24;

/**
 * Slowly scrolls the sample list by itself, so visitors see how many parts there are without touching it.
 * At the bottom it waits, glides back to the top, and starts again. It stops while the pointer or focus is inside,
 * for a few seconds after a touch or wheel, while the list is off screen, and when motion is reduced.
 */
function useAutoScroll(listRef: RefObject<HTMLElement | null>, rootRef: RefObject<HTMLElement | null>, enabled: boolean) {
  useEffect(() => {
    const list = listRef.current;
    const root = rootRef.current;
    if (!enabled || !list || !root || typeof IntersectionObserver === 'undefined') return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    let raf = 0;
    let last = 0;
    let pos = list.scrollTop;
    let visible = false;
    let inside = false;
    let holdUntil = performance.now() + 1200;
    let rewind = false;

    const tick = (t: number) => {
      raf = requestAnimationFrame(tick);
      const dt = last ? Math.min(64, t - last) : 0;
      last = t;
      if (!visible || inside || t < holdUntil) {
        pos = list.scrollTop; // pick up wherever the visitor left it
        return;
      }
      if (rewind) {
        rewind = false;
        list.scrollTo({ top: 0, behavior: 'smooth' });
        holdUntil = t + 1800;
        return;
      }
      const max = list.scrollHeight - list.clientHeight;
      if (max <= 1) return;
      if (pos >= max - 1) {
        rewind = true;
        holdUntil = t + 1600;
        return;
      }
      pos = Math.min(max, pos + (SCROLL_PX_PER_S * dt) / 1000);
      list.scrollTop = pos;
    };

    const io = new IntersectionObserver(([e]) => (visible = !!e?.isIntersecting), { threshold: 0.3 });
    io.observe(list);
    const enter = (e: PointerEvent) => e.pointerType === 'mouse' && (inside = true);
    const leave = () => {
      inside = false;
      holdUntil = performance.now() + 1500;
    };
    const focusIn = () => (inside = true);
    const focusOut = (e: FocusEvent) => !root.contains(e.relatedTarget as Node | null) && leave();
    const nudge = () => (holdUntil = performance.now() + 4000); // the visitor scrolled it themselves
    root.addEventListener('pointerenter', enter);
    root.addEventListener('pointerleave', leave);
    root.addEventListener('focusin', focusIn);
    root.addEventListener('focusout', focusOut);
    list.addEventListener('wheel', nudge, { passive: true });
    list.addEventListener('touchstart', nudge, { passive: true });
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      root.removeEventListener('pointerenter', enter);
      root.removeEventListener('pointerleave', leave);
      root.removeEventListener('focusin', focusIn);
      root.removeEventListener('focusout', focusOut);
      list.removeEventListener('wheel', nudge);
      list.removeEventListener('touchstart', nudge);
    };
  }, [listRef, rootRef, enabled]);
}

/** Only the main categories as chips; searching finds everything else. */
const CHIPS = CATEGORIES.filter((c) => ['All', 'Microcontrollers', 'Power', 'Sensors'].includes(c));

export function PartDrawer({ inputRef, search, request, onOpenWorkspace, title = 'Component Library' }: Props) {
  const [cat, setCat] = useState('All');
  const [open, setOpen] = useState<string | null>(null);
  const { groups, loading, failed } = useLibraryResults(search, '', cat);
  const rootRef = useRef<HTMLDivElement>(null);
  // A part picked in the strip opens here and scrolls into view.
  useEffect(() => {
    if (!request) return;
    setCat('All');
    setOpen(request.q);
    requestAnimationFrame(() => inputRef.current?.querySelector(`[data-mpn="${CSS.escape(request.q)}"]`)?.scrollIntoView({ block: 'nearest' }));
  }, [request, inputRef]);
  // The list scrolls itself until a part is chosen; then it holds so the visitor can open the workspace.
  useAutoScroll(inputRef, rootRef, open === null);

  const toggle = (id: string) => setOpen((o) => (o === id ? null : id));
  const chosen = groups.flatMap((g) => g.items).find((p) => p.id === open) ?? null;

  return (
    <div className="drawer" aria-label={title} ref={rootRef}>
      <div className="dr-head">
        <b>{title}</b>
      </div>

      <div className="chips" aria-label="Filter by category">
        {CHIPS.map((c) => (
          <button key={c} type="button" aria-pressed={cat === c} onClick={() => (setCat(c), setOpen(null))}>
            {c}
          </button>
        ))}
      </div>

      <div className="plist" id="plist" ref={inputRef} tabIndex={-1} aria-label="Components" aria-busy={loading}>
        {failed && (
          <div className="pitem-note is-error" role="alert">
            {failed}
          </div>
        )}
        {groups.map((g) =>
          g.items.map((p) => {
            const isOpen = open === p.id;
            return (
              <div key={p.id} data-mpn={p.mpn}>
                <button type="button" className="pitem" aria-expanded={isOpen} aria-label={p.mpn} onClick={() => toggle(p.id)}>
                  <PartArt mpn={p.mpn} kind={p.pic} className="pitem-art" silk={false} />
                  <span className="nm">{p.mpn}</span>
                  <Icon name="chev" className="chev" />
                </button>
                {isOpen && (
                  <div className="pdetail">
                    {p.rows.map((r) => (
                      <div key={r.key} className="spec">
                        <span className="k">{r.key}</span>
                        <span className="raw">{r.quoted ? `"${r.raw}"` : r.raw}</span>
                        <span className="val">{r.value}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          }),
        )}
      </div>

      <div className="dr-foot">
        <button type="button" className="btn btn-primary dr-open" title={chosen ? `Open the workspace with ${chosen.mpn}` : undefined} onClick={() => onOpenWorkspace?.(chosen?.mpn ?? null)}>
          Open workspace
        </button>
      </div>
    </div>
  );
}
