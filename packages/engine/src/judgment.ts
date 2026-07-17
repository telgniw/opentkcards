import { Frame } from "./frames.js";
import type { Game } from "./game.js";
import type { CardInstance, PlayerId } from "./events.js";
import type { JudgmentPayload } from "./ctx.js";
import { ensureDrawAvailable } from "./ctx.js";
import { fireTriggers } from "./triggers.js";
import { guardContent } from "./errors.js";

// A judgment: reveal the top draw card into resolution, let
// on-judgment-revealed skills modify it, hand the FINAL card to the verdict
// callback, let after-judgment skills react to (or claim) it, then discard
// whatever is left. Pushed by EffectContext.judge (ctx.ts) — see that
// method's doc comment for the content-facing contract, and JudgmentPayload
// for the modify/claim extension point later tasks (5: modify, 6: claim)
// hang off of.
//
// Self-tracking state machine, staged like DamageFrame: the answer to "what
// is the current judgment card" is re-resolved from state on every read
// (never a cached CardInstance), so a modify skill reassigning
// `judgment.card` between stages is picked up for free. Never mutates
// g.state directly — all mutation goes through g._emit.
export class JudgmentFrame extends Frame {
  private stage: "reveal" | "verdict" | "after" | "discard" = "reveal";
  // Set once the reveal actually lands a card; shared BY REFERENCE with
  // every on-judgment-revealed/after-judgment TriggerContext this frame
  // fires, exactly like DamageFrame.damage. Stays null only on the fizzle
  // path (draw and discard both empty), which pops before this matters.
  private judgment: JudgmentPayload | null = null;

  constructor(
    private judgingPlayer: PlayerId,
    private reason: string,
    private onVerdict: (card: Readonly<CardInstance>) => void,
    private contentId: string,
  ) {
    super();
  }

  private currentCard(g: Game): Readonly<CardInstance> | undefined {
    if (!this.judgment) return undefined;
    const id = this.judgment.card;
    return g.state.resolution.find((c) => c.instanceId === id);
  }

  proceed(g: Game): void {
    switch (this.stage) {
      case "reveal": {
        this.stage = "verdict";
        if (!ensureDrawAvailable(g)) {
          // fizzle: nothing anywhere to reveal. No events for the judgment
          // itself, onVerdict never runs, frame pops cleanly.
          g._pop(this);
          return;
        }
        const top = g.state.draw[g.state.draw.length - 1]!;
        g._emit({
          t: "cards-moved",
          cards: [top.instanceId],
          from: { zone: "draw" },
          to: { zone: "resolution" },
          reason: this.reason,
        });
        this.judgment = { player: this.judgingPlayer, card: top.instanceId };
        fireTriggers(g, "on-judgment-revealed", { judgment: this.judgment });
        return; // triggers may have pushed frames; they run first
      }
      case "verdict": {
        this.stage = "after";
        // re-resolve from state: a modify skill may have swapped the card
        const card = this.currentCard(g);
        // NOTE: the engine hands onVerdict the raw CardInstance and cannot
        // rewrite content's suit reads. Content that inspects `card.suit`
        // here (or in on-judgment-revealed/after-judgment) must instead call
        // ctx.effectiveSuit(this.judgingPlayer, card) — see JudgmentPayload
        // (ctx.ts) for the full contract. onVerdict is a closure over the
        // ctx captured when content called ctx.judge(), so ctx.effectiveSuit
        // is already reachable inside it with no further wiring here.
        if (card)
          guardContent(this.contentId, "judgment-verdict", () =>
            this.onVerdict(card),
          );
        return;
      }
      case "after": {
        this.stage = "discard";
        fireTriggers(g, "after-judgment", { judgment: this.judgment! });
        return; // triggers may have pushed frames; they run first
      }
      case "discard": {
        // re-resolve again: a claim skill may already have moved it to a hand
        const card = this.currentCard(g);
        if (card)
          g._emit({
            t: "cards-moved",
            cards: [card.instanceId],
            from: { zone: "resolution" },
            to: { zone: "discard" },
            reason: "judgment-done",
          });
        g._pop(this);
        return;
      }
    }
  }
}
