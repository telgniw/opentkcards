import type { PlayerId } from "./events.js";
import type { Game } from "./game.js";
import { player } from "./state.js";

// Accessor implementations shared by the EffectContext (ctx.ts) and
// RulesQuery (query.ts) facades. Both compose this object so the two read
// surfaces cannot drift apart.
export interface StateReaders {
  hpOf(player: PlayerId): number;
  maxHpOf(player: PlayerId): number;
  characterOf(player: PlayerId): string; // character def id
  factionOf(player: PlayerId): string; // public character data, unlike role
  usesThisPlayPhase(player: PlayerId, defId: string): number;
  playsThisPlayPhase(player: PlayerId, defId: string): number;
  // Raw role id, regardless of public/hidden status; null when the mode
  // assigns no role (or none yet). NOT part of RulesQuery: query.ts
  // destructures roleOf out before spreading this object, so the runtime
  // RulesQuery carries no roleOf property either (pinned in state.test.ts)
  // — see ctx.ts's EffectContext.roleOf doc for why (a target/playable
  // filter keyed on a hidden role could leak it to another player).
  // EffectContext DOES compose it (see makeEffectContext).
  roleOf(player: PlayerId): string | null;
}

export function stateReaders(g: Game): StateReaders {
  const counter = (
    id: PlayerId,
    defId: string,
    map: "playPhaseUses" | "playPhasePlays",
  ): number => {
    const t = g.state.turn;
    return t && t.active === id ? t[map][defId] ?? 0 : 0;
  };
  return {
    hpOf: (id) => player(g.state, id).hp,
    maxHpOf: (id) => player(g.state, id).maxHp,
    characterOf: (id) => player(g.state, id).character.id,
    factionOf: (id) => player(g.state, id).character.faction,
    usesThisPlayPhase: (id, defId) => counter(id, defId, "playPhaseUses"),
    playsThisPlayPhase: (id, defId) => counter(id, defId, "playPhasePlays"),
    roleOf: (id) => player(g.state, id).role?.id ?? null,
  };
}
