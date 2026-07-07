import type { PlayerId } from "./events.js";
import type { Game } from "./game.js";
import { player } from "./state.js";
import { seatDistance } from "./distance.js";

// Read-only facade for content rule predicates (playableWhen, target
// filters). Deliberately does NOT expose GameState: predicates read through
// accessors only, keeping events the single mutation path. Distance and
// range become modifier-aware in a later task; the interface is stable from
// day one.
export interface RulesQuery {
  hpOf(player: PlayerId): number;
  maxHpOf(player: PlayerId): number;
  characterOf(player: PlayerId): string; // character def id
  distance(from: PlayerId, to: PlayerId): number;
  attackRange(player: PlayerId): number;
  usesThisPlayPhase(player: PlayerId, defId: string): number;
  playsThisPlayPhase(player: PlayerId, defId: string): number;
}

export function makeRulesQuery(g: Game): RulesQuery {
  const counter = (
    player: PlayerId,
    defId: string,
    map: "playPhaseUses" | "playPhasePlays",
  ): number => {
    const t = g.state.turn;
    return t && t.active === player ? t[map][defId] ?? 0 : 0;
  };
  return {
    hpOf: (p) => player(g.state, p).hp,
    maxHpOf: (p) => player(g.state, p).maxHp,
    characterOf: (p) => player(g.state, p).character.id,
    distance: (from, to) => seatDistance(g.state, from, to),
    // intentionally player-independent until the weapon-modifier task
    attackRange: () => 1,
    usesThisPlayPhase: (p, d) => counter(p, d, "playPhaseUses"),
    playsThisPlayPhase: (p, d) => counter(p, d, "playPhasePlays"),
  };
}
