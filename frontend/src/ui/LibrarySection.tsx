import { RefObject } from 'react';
import { PartDrawer } from './PartDrawer';
import type { useSearch } from './useSearch';

interface Props {
  inputRef: RefObject<HTMLDivElement | null>;
  search: ReturnType<typeof useSearch>;
  signedIn: boolean;
  /** A part picked elsewhere on the page (the parts strip) to open here. */
  request?: { q: string; n: number };
  /** Opens the workspace, on the chosen part when there is one (guests sign in first). */
  onOpenWorkspace: (mpn: string | null) => void;
  /** Opens the Custom Part Creator with an empty part (guests sign in first). */
  onBlank: () => void;
}

/** Two ways in: start from a blank component, or choose a part from the library. Both boxes are the same height. */
export function LibrarySection({ inputRef, search, signedIn, request, onOpenWorkspace, onBlank }: Props) {
  return (
    <section className="block lib-section" id="library" aria-labelledby="library-title">
      <div className="wrap">
        <h2 id="library-title" className="strip-title lib-title">
          Simulate bill of components on our workspace
        </h2>
        <div className="lib-split">
          <div className="drawer lib-blank" aria-label="Blank component">
            <div className="dr-head">
              <b>Blank component</b>
            </div>
            <button type="button" className="lib-blank-body" onClick={onBlank} aria-label="Start a blank component">
              <span className="lib-blank-art" aria-hidden="true">
                <svg viewBox="0 0 24 24" className="ico">
                  <path d="M12 5v14M5 12h14" />
                </svg>
              </span>
            </button>
            <div className="dr-foot">
              <button type="button" className="btn btn-primary dr-open" onClick={onBlank}>
                Start blank
              </button>
            </div>
          </div>
          <PartDrawer title="Choose part" inputRef={inputRef} search={search} signedIn={signedIn} request={request} onOpenWorkspace={onOpenWorkspace} />
        </div>
      </div>
    </section>
  );
}
