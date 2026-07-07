import type { PlayerId } from "./events.js";
import type { GameState } from "./state.js";
import type { Game } from "./game.js";
import { seatDistance } from "./distance.js";

// Read-only facade for content rule predicates (playableWhen, target
// filters). Distance and range become modifier-aware in a later task; the
// interface is stable from day one.
export interface RulesQuery {
  readonly state: GameState;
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
    state: g.state,
    distance: (from, to) => seatDistance(g.state, from, to),
    attackRange: () => 1,
    usesThisPlayPhase: (p, d) => counter(p, d, "playPhaseUses"),
    playsThisPlayPhase: (p, d) => counter(p, d, "playPhasePlays"),
  };
}
