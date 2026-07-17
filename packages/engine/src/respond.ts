import { Frame } from "./frames.js";
import type { Game } from "./game.js";
import type { ChosenAction, QuestionContext } from "./questions.js";
import type { CardInstance, PlayerId } from "./events.js";
import type { ResponseWindowOptions } from "./ctx.js";
import { player } from "./state.js";
import { guardContent } from "./errors.js";
import { fireTriggers } from "./triggers.js";

export class ResponseWindowFrame extends Frame {
  private idx = 0;
  private done = false;
  // cards the current responder has contributed toward opts.count so far;
  // reset whenever the responder passes (a partial contribution is wasted)
  private collected: CardInstance[] = [];
  // Set right after firing on-response-demanded for the CURRENT ask
  // attempt (see the while loop below), so the re-entry once that fire's
  // TriggerQueueFrame — and anything IT pushed, e.g. a lord-guard sub-poll
  // — has fully drained asks the responder directly instead of re-firing.
  // A no-op fire (no content binds this seam) pushes nothing, so the very
  // next pump tick reaches the same effect in one extra, harmless iteration.
  // Reset to false wherever a FRESH ask attempt begins: on pass, on a dead
  // responder's auto-skip, on a partial (not-yet-satisfied) contribution —
  // whether the responder's own play or an external one via
  // satisfyExternally — so a count>1 demand re-offers delegation once per
  // still-needed card (the classic warlord-vs-lord double-dodge ruling).
  private demandFired = false;
  // contentId: content id that opened the window; throws inside its accept
  // filter and callbacks are attributed to it
  constructor(
    private opts: ResponseWindowOptions,
    private contentId: string,
  ) {
    super();
  }

  // Engine-internal completion hook bound into the on-response-demanded
  // payload (ctx.ts's RespondDemandPayload.satisfy); called from within a
  // delegation skill's own sub-poll onPlayed (e.g. base-set's lord-guard)
  // when an external contribution answers the CURRENT responder's demand.
  // Attributed to that responder (this.opts.responders[this.idx]) — never
  // to whoever actually paid — mirrors a real respond-card answer in every
  // way but WHO the played card came out of; the caller has already moved
  // `cards` out of the volunteer's hand (its own nested window did that).
  private satisfyExternally(g: Game, cards: readonly CardInstance[]): void {
    // stale or double call (the window already completed): ignore rather
    // than corrupt — onPlayed/onAllDeclined must fire exactly once
    if (this.done) return;
    this.collected.push(...cards);
    if (this.collected.length >= (this.opts.count ?? 1)) {
      this.done = true;
      const responder = this.opts.responders[this.idx]!;
      guardContent(this.contentId, "response-callback", () =>
        this.opts.onPlayed(responder, [...this.collected]),
      );
      return;
    }
    // demand not yet fully met: the next ask attempt (for the still-needed
    // remainder) gets its own fresh chance at delegation
    this.demandFired = false;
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
          reason: this.opts.reason ?? "response",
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
        this.demandFired = false;
      } else {
        this.idx++; // pass: move to next responder
        this.collected = []; // wasted: a partial contribution does not carry over
        this.demandFired = false;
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
        this.demandFired = false;
        continue;
      }
      // Give content a chance to delegate THIS ask before it ever reaches
      // the responder — fires only here (never for the dead-skip above),
      // and at most once per ask attempt. See ctx.ts's RespondDemandPayload
      // and base-set's lord-guard for the first consumer.
      if (!this.demandFired) {
        this.demandFired = true;
        fireTriggers(g, "on-response-demanded", {
          respond: {
            to: responder,
            demand: this.opts.demand,
            count: (this.opts.count ?? 1) - this.collected.length,
            accept: this.opts.accept,
            satisfy: (cards) => this.satisfyExternally(g, cards),
          },
        });
        return;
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
