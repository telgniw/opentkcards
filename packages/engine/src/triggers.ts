export type TimingPoint =
  | "before-card-played"
  | "after-card-played"
  | "when-targeted"
  | "before-damage-applied"
  | "after-damage-applied"
  | "on-phase-start"
  | "on-phase-end"
  | "on-death";

import type { Game } from "./game.js";
import type { TriggerContext } from "./ctx.js";
import { Frame } from "./frames.js";
import type { ChosenAction } from "./questions.js";
import type { PlayerId } from "./events.js";
import { makeEffectContext } from "./ctx.js";
import { player } from "./state.js";

export type TriggerData = Partial<
  Pick<TriggerContext, "damage" | "playedCard" | "phase" | "dying">
>;

export function fireTriggers(g: Game, at: TimingPoint, data: TriggerData): void {
  const actor = g.state.turn?.active ?? g.state.players[0]!.id;
  const start = g.state.players.findIndex((p) => p.id === actor);
  const n = g.state.players.length;
  const eligible: { owner: PlayerId; skillId: string }[] = [];
  for (let k = 0; k < n; k++) {
    const p = g.state.players[(start + k) % n]!;
    if (!p.alive) continue;
    for (const skillId of g.registry.character(p.character.id).skills) {
      const skill = g.registry.skill(skillId);
      if (skill.at !== at) continue;
      eligible.push({ owner: p.id, skillId });
    }
  }
  if (eligible.length > 0) g._push(new TriggerQueueFrame(at, eligible, data));
}

class TriggerQueueFrame extends Frame {
  private idx = 0;
  constructor(
    private at: TimingPoint,
    private queue: { owner: PlayerId; skillId: string }[],
    private data: TriggerData,
  ) {
    super();
  }

  private ctxFor(g: Game, owner: PlayerId): TriggerContext {
    return { ...makeEffectContext(g, owner), owner, ...this.data };
  }

  proceed(g: Game, answer?: ChosenAction): void {
    if (answer && answer.type === "choose") {
      const item = this.queue[this.idx]!;
      this.idx++;
      if (answer.value === "yes")
        g.registry.skill(item.skillId).effect(this.ctxFor(g, item.owner));
      return; // effect may have pushed frames; run them, then continue queue
    }
    while (this.idx < this.queue.length) {
      const item = this.queue[this.idx]!;
      if (!player(g.state, item.owner).alive) {
        this.idx++;
        continue;
      }
      const skill = g.registry.skill(item.skillId);
      const ctx = this.ctxFor(g, item.owner);
      if (!skill.when(ctx)) {
        this.idx++;
        continue;
      }
      if (skill.forced) {
        this.idx++;
        skill.effect(ctx);
        return; // let any pushed frames run before the next trigger
      }
      g._ask(this, {
        id: g._nextQuestionId(),
        to: item.owner,
        kind: "skill-offer",
        prompt: `skill.${item.skillId}.offer`,
        options: [
          { id: "yes", label: "opt.yes", action: { type: "choose", value: "yes" } },
          { id: "no", label: "opt.no", action: { type: "choose", value: "no" } },
        ],
      });
      return;
    }
    g._pop(this);
  }
}
