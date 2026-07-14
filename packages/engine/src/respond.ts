import { Frame } from "./frames.js";
import type { Game } from "./game.js";
import type { ChosenAction, QuestionContext } from "./questions.js";
import type { CardInstance, PlayerId } from "./events.js";
import type { ResponseWindowOptions } from "./ctx.js";
import { player } from "./state.js";
import { guardContent } from "./errors.js";

export class ResponseWindowFrame extends Frame {
  private idx = 0;
  private done = false;
  // cards the current responder has contributed toward opts.count so far;
  // reset whenever the responder passes (a partial contribution is wasted)
  private collected: CardInstance[] = [];
  // contentId: content id that opened the window; throws inside its accept
  // filter and callbacks are attributed to it
  constructor(
    private opts: ResponseWindowOptions,
    private contentId: string,
  ) {
    super();
  }

  proceed(g: Game, answer?: ChosenAction): void {
    if (this.done) {
      g._pop(this);
      return;
    }
    if (answer) {
      if (answer.type === "respond-card") {
        const responder = this.opts.responders[this.idx]!;
        const card = player(g.state, responder).hand.find(
          (c) => c.instanceId === answer.card,
        )!;
        g._emit({
          t: "cards-moved",
          cards: [card.instanceId],
          from: { zone: "hand", owner: responder },
          to: { zone: "discard" },
          reason: "response",
        });
        this.collected.push(card);
        if (this.collected.length >= (this.opts.count ?? 1)) {
          this.done = true;
          // may push frames above us; hand out a copy so content cannot
          // hold or mutate the frame's private array
          guardContent(this.contentId, "response-callback", () =>
            this.opts.onPlayed(responder, [...this.collected]),
          );
          return;
        }
        // demand not yet met: fall through and re-ask the same responder
        // (idx unchanged); the ask loop below rebuilds options from their
        // remaining hand, so the played card cannot be offered again
      } else {
        this.idx++; // pass: move to next responder
        this.collected = []; // wasted: a partial contribution does not carry over
      }
    }
    // ask every alive responder in turn, whether or not they currently hold
    // an accepted card — "declining" is a real choice, not just an artifact
    // of an empty hand, so the window always surfaces (pass is always legal)
    while (this.idx < this.opts.responders.length) {
      const responder = this.opts.responders[this.idx]!;
      const p = player(g.state, responder);
      if (!p.alive) {
        this.idx++;
        this.collected = []; // collected's lifetime is tied to idx: no carry-over
        continue;
      }
      const playable = guardContent(this.contentId, "response-accept", () =>
        p.hand.filter(this.opts.accept),
      );
      g._ask(this, {
        id: g._nextQuestionId(),
        to: responder,
        kind: "response-window",
        prompt: this.opts.prompt,
        context: {
          ...this.opts.context,
          needed: (this.opts.count ?? 1) - this.collected.length,
        },
        options: [
          ...playable.map((c) => ({
            id: `respond:${c.instanceId}`,
            label: `card.${c.defId}`,
            action: { type: "respond-card" as const, card: c.instanceId },
          })),
          { id: "pass", label: "opt.pass", action: { type: "pass" as const } },
        ],
      });
      return;
    }
    this.done = true;
    // may push frames above us
    guardContent(this.contentId, "response-callback", () =>
      this.opts.onAllDeclined(),
    );
  }
}

export class ChooseFrame extends Frame {
  private asked = false;
  constructor(
    private player_: PlayerId,
    private prompt: string,
    private choices: { id: string; label: string }[],
    private onChosen: (id: string) => void,
    private contentId: string,
    private context?: QuestionContext,
  ) {
    super();
  }
  proceed(g: Game, answer?: ChosenAction): void {
    if (answer && answer.type === "choose") {
      g._pop(this);
      guardContent(this.contentId, "choose-callback", () =>
        this.onChosen(answer.value),
      );
      return;
    }
    if (this.asked) throw new Error("invariant: choose frame re-entered");
    this.asked = true;
    g._ask(this, {
      id: g._nextQuestionId(),
      to: this.player_,
      kind: "choose",
      prompt: this.prompt,
      context: this.context,
      options: this.choices.map((c) => ({
        id: c.id,
        label: c.label,
        action: { type: "choose", value: c.id },
      })),
    });
  }
}
