import { Rules } from './Rules';

/**
 * Rules and checks are one page, reachable as /rules (the rule library) and as /projects/<name>/rules or
 * /projects/<name>/compatibility (every rule with what it found on that board).
 */
export function Compatibility() {
  return <Rules />;
}
