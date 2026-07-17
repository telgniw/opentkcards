import type { PlayerId } from "./events.js";
import type { Game } from "./game.js";
import { effectiveDistance, attackRange } from "./distance.js";
import { stateReaders } from "./readers.js";

// Read-only facade for content rule predicates (playableWhen, target
// filters). Deliberately does NOT expose GameState: predicates read through
// accessors only, keeping events the single mutation path.
export interface RulesQuery {
  hpOf(player: PlayerId): number;
  maxHpOf(player: PlayerId): number;
  characterOf(player: PlayerId): string; // character def id
  factionOf(player: PlayerId): string; // public character data, unlike role
  distance(from: PlayerId, to: PlayerId): number;
  attackRange(player: PlayerId): number;
  usesThisPlayPhase(player: PlayerId, defId: string): number;
  playsThisPlayPhase(player: PlayerId, defId: string): number;
}

export function makeRulesQuery(g: Game): RulesQuery {
  // roleOf is destructured OUT, not just left off the interface: a blanket
  // spread would carry it on the runtime object, and RulesQuery must not
  // expose roles even dynamically — a target/playable filter keyed on a
  // hidden role could leak it through which options turn out legal (see
  // readers.ts; state.test.ts pins the runtime absence).
  const { roleOf: _roleOf, ...readers } = stateReaders(g);
  return {
    ...readers,
    distance: (from, to) => effectiveDistance(g.state, g.registry, from, to),
    attackRange: (p) => attackRange(g.state, g.registry, p),
  };
}
