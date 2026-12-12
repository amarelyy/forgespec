import { RefObject } from 'react';
import { PartDrawer } from './PartDrawer';
import type { useSearch } from './useSearch';

interface Props {
  inputRef: RefObject<HTMLInputElement | null>;
  search: ReturnType<typeof useSearch>;
  signedIn: boolean;
  onNeedLogin: (reason: string) => void;
  onGuest: () => void;
  onSignUp: () => void;
}

/** Comes right after the walkthrough: "you watched it, now try it". The header search ("/") covers quick look-ups. */
export function LibrarySection({ inputRef, search, signedIn, onNeedLogin, onGuest, onSignUp }: Props) {
  return (
    <section className="block lib-section" id="library" aria-labelledby="library-title">
      <div className="wrap lib-section-grid">
        <div className="lib-copy">
          <h2 id="library-title">
            Save time and
            <br />
            check parts now
          </h2>
          <p>Search any part number and read the specs the way ForgeSpec parses them. No account needed.</p>
          {!signedIn && (
            <div className="lib-acts">
              <button type="button" className="btn btn-primary" onClick={onGuest}>
                Browse parts as guest
              </button>
              <button type="button" className="btn btn-outline" onClick={onSignUp}>
                Sign Up
              </button>
            </div>
          )}
        </div>
        <PartDrawer inputRef={inputRef} search={search} signedIn={signedIn} onNeedLogin={onNeedLogin} />
      </div>
    </section>
  );
}
