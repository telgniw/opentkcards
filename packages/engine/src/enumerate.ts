import type { Game } from "./game.js";
import type { PlayerId } from "./events.js";
import type { QuestionOption } from "./questions.js";
import { player } from "./state.js";
import { guardContent } from "./errors.js";
import { makeRulesQuery } from "./query.js";

export function enumeratePlayOptions(
  g: Game,
  self: PlayerId,
): QuestionOption[] {
  const options: QuestionOption[] = [];
  const hand = player(g.state, self).hand;
  const q = makeRulesQuery(g);
  // display-only: candidates rotate clockwise starting after self, not
  // absolute seat order (engine cannot import base-set's shared fromAnchor
  // helper, so the same rotation is reimplemented locally here)
  const ps = g.state.players;
  const si = ps.findIndex((p) => p.id === self);
  const ordered = [...ps.slice(si + 1), ...ps.slice(0, si)];
  for (const card of hand) {
    const def = g.registry.card(card.defId);
    if (
      def.playableWhen &&
      !guardContent(def.id, "card-playable-when", () =>
        def.playableWhen!(q, self),
      )
    )
      continue;
    if (def.targets.count === 0) {
      options.push({
        id: `play:${card.instanceId}`,
        label: `card.${def.id}`,
        action: { type: "play-card", card: card.instanceId, targets: [] },
      });
      continue;
    }
    for (const cand of ordered) {
      if (!cand.alive) continue;
      if (
        def.targets.filter &&
        !guardContent(def.id, "card-target-filter", () =>
          def.targets.filter!(q, self, cand.id),
        )
      )
        continue;
      options.push({
        id: `play:${card.instanceId}:${cand.id}`,
        label: `card.${def.id}`,
        action: {
          type: "play-card",
          card: card.instanceId,
          targets: [cand.id],
        },
      });
    }
  }
  options.push({ id: "pass", label: "opt.pass", action: { type: "pass" } });
  return options;
}
