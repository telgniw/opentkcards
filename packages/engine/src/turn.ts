import { Frame } from "./frames.js";
import type { Game } from "./game.js";
import type { ChosenAction } from "./questions.js";
import type { ModeDef } from "./content.js";
import type { PlayerId } from "./events.js";
import { makePhaseContext } from "./ctx.js";
import { player } from "./state.js";
import { fireTriggers } from "./triggers.js";

export class TurnDirector extends Frame {
  private seatIdx = -1;
  private phaseIdx = 0;
  constructor(private mode: ModeDef) {
    super();
  }

  proceed(g: Game): void {
    if (this.phaseIdx >= this.mode.phases.length || this.seatIdx < 0) {
      // advance to next alive player's turn
      const n = g.state.players.length;
      let found = false;
      for (let step = 1; step <= n; step++) {
        const idx = (this.seatIdx + step + n) % n; // seatIdx starts at -1: first turn is seat 0
        if (g.state.players[idx]!.alive) {
          this.seatIdx = idx;
          found = true;
          break;
        }
      }
      // the mode must end the game before all players are dead
      if (!found) throw new Error("invariant: no alive player to advance to");
      this.phaseIdx = 0;
      g._emit({ t: "turn-started", player: g.state.players[this.seatIdx]!.id });
      return;
    }
    const active = g.state.players[this.seatIdx]!.id;
    const phase = this.mode.phases[this.phaseIdx]!;
    this.phaseIdx++;
    g._push(new PhaseFrame(phase.id, active, () =>
      phase.run(makePhaseContext(g, active, this.mode.id), active),
    ));
  }
}

class PhaseFrame extends Frame {
  private stage: "announce" | "body" | "end" = "announce";
  private payload: { id: string; player: PlayerId; skipped: boolean } | null =
    null;
  constructor(
    private phaseId: string,
    private player: PlayerId,
    private body: () => void,
  ) {
    super();
  }
  proceed(g: Game): void {
    if (this.stage === "announce") {
      this.stage = "body";
      g._emit({ t: "phase-started", player: this.player, phase: this.phaseId });
      this.payload = { id: this.phaseId, player: this.player, skipped: false };
      fireTriggers(g, "on-phase-start", { phase: this.payload });
      return; // trigger queue (if any) runs above us
    }
    if (this.stage === "body") {
      this.stage = "end";
      if (!this.payload!.skipped) this.body(); // may push child frames
      return;
    }
    g._emit({ t: "phase-ended", player: this.player, phase: this.phaseId });
    g._pop(this);
  }
}

export class DiscardToLimitFrame extends Frame {
  constructor(private player_: PlayerId, private limit: number) {
    super();
  }
  proceed(g: Game, answer?: ChosenAction): void {
    if (answer && answer.type === "respond-card") {
      g._emit({
        t: "cards-moved",
        cards: [answer.card],
        from: { zone: "hand", owner: this.player_ },
        to: { zone: "discard" },
        reason: "hand-limit",
      });
    }
    const hand = player(g.state, this.player_).hand;
    if (hand.length <= Math.max(0, this.limit)) {
      g._pop(this);
      return;
    }
    g._ask(this, {
      id: g._nextQuestionId(),
      to: this.player_,
      kind: "discard-to-limit",
      prompt: "q.discard-to-limit",
      context: { needed: hand.length - Math.max(0, this.limit) },
      options: hand.map((c) => ({
        id: `discard:${c.instanceId}`,
        label: `card.${c.defId}`,
        action: { type: "respond-card", card: c.instanceId },
      })),
    });
  }
}
