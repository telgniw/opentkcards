import { Frame } from "./frames.js";
import type { Game } from "./game.js";
import type { ChosenAction } from "./questions.js";
import type { PlayerId } from "./events.js";
import { enumeratePlayOptions } from "./enumerate.js";
import { makeEffectContext } from "./ctx.js";
import { fireTriggers } from "./triggers.js";
import { player } from "./state.js";

export class PlayLoopFrame extends Frame {
  constructor(private player: PlayerId) {
    super();
  }
  proceed(g: Game, answer?: ChosenAction): void {
    if (answer) {
      if (answer.type === "pass") {
        g._pop(this);
        return;
      }
      if (answer.type === "play-card") {
        g._push(new CardPlayFrame(this.player, answer.card, answer.targets));
        return;
      }
      throw new Error("unexpected answer type in play loop");
    }
    g._ask(this, {
      id: g._nextQuestionId(),
      to: this.player,
      kind: "play-phase-action",
      prompt: "q.play-or-pass",
      options: enumeratePlayOptions(g, this.player),
    });
  }
}

export class CardPlayFrame extends Frame {
  private stage: "start" | "resolve" | "finish" = "start";
  constructor(
    private player_: PlayerId,
    private card: number,
    private targets: PlayerId[],
  ) {
    super();
  }
  proceed(g: Game): void {
    if (this.stage === "start") {
      this.stage = "resolve";
      const inst = player(g.state, this.player_).hand.find(
        (c) => c.instanceId === this.card,
      );
      if (!inst) throw new Error("invariant: played card not in hand");
      g._emit({
        t: "cards-moved",
        cards: [this.card],
        from: { zone: "hand", owner: this.player_ },
        to: { zone: "resolution" },
        reason: "play",
      });
      g._emit({
        t: "card-played",
        player: this.player_,
        card: this.card,
        targets: this.targets,
      });
      fireTriggers(g, "before-card-played", {
        playedCard: { player: this.player_, card: inst, targets: this.targets },
      });
      return;
    }
    if (this.stage === "resolve") {
      this.stage = "finish";
      const inst = g.state.resolution.find((c) => c.instanceId === this.card)!;
      const def = g.registry.card(inst.defId);
      def.resolve(makeEffectContext(g, this.player_), this.targets, inst);
      return;
    }
    const inst = g.state.resolution.find((c) => c.instanceId === this.card);
    if (inst)
      g._emit({
        t: "cards-moved",
        cards: [this.card],
        from: { zone: "resolution" },
        to: { zone: "discard" },
        reason: "after-play",
      });
    // pop BEFORE firing: fireTriggers pushes a frame, and _pop asserts top
    g._pop(this);
    fireTriggers(g, "after-card-played", {
      playedCard: {
        player: this.player_,
        card: inst ?? g.state.discard.find((c) => c.instanceId === this.card)!,
        targets: this.targets,
      },
    });
  }
}
