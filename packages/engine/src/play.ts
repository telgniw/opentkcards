import { Frame } from "./frames.js";
import type { Game } from "./game.js";
import type { ChosenAction } from "./questions.js";
import type { CardInstance, PlayerId } from "./events.js";
import { enumeratePlayOptions } from "./enumerate.js";
import { makeEffectContext } from "./ctx.js";
import { fireTriggers } from "./triggers.js";
import { player } from "./state.js";
import { guardContent } from "./errors.js";

export class PlayLoopFrame extends Frame {
  constructor(private player: PlayerId) {
    super();
  }
  proceed(g: Game, answer?: ChosenAction): void {
    // active player can die mid-turn (self/reflected damage); stop asking
    if (!player(g.state, this.player).alive) {
      g._pop(this);
      return;
    }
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
  private stage: "start" | "targeted" | "resolve" | "finish" = "start";
  // captured once at start: CardInstance identity survives zone moves, so
  // trigger payloads stay valid wherever resolve/triggers relocate the card
  private inst: CardInstance | null = null;
  private cancelled = false;
  // Players locked out of responding to THIS play — set by ctx.lockResponse
  // (ctx.ts) while this frame is on the stack, read back by ctx.
  // isResponseLocked. Base-set's judgment-no-dodge (horseman, T7) is the
  // first writer: a red verdict on his own on-card-targeted judgment locks
  // the attack's target here, and basics.ts's attack resolve skips opening
  // its dodge window entirely for a locked target (no window at all, so
  // e.g. the warlord's double-response demand is moot).
  readonly responseLocked = new Set<PlayerId>();
  constructor(
    private player_: PlayerId,
    private card: number,
    private targets: PlayerId[],
  ) {
    super();
  }
  // Rewrites this play's target list: replaces `from` with `to`. The sole
  // caller is ctx.retargetPlay (ctx.ts), which ALSO emits the play-retargeted
  // event for resolutionMeta/replay truth (state.ts's applyEvent) — the two
  // stay in lockstep because this is their only shared caller. `card` must
  // match this frame's own currently-resolving card (defensive: reached via
  // currentPlayFrame, so a mismatch means the caller named the wrong play —
  // a content bug, not a reachable player action).
  //
  // Reassigns `targets` to a NEW array rather than mutating the existing one
  // in place: the CURRENT on-card-targeted firing's TriggerQueueFrame (see
  // fireTriggers/ctxFor in triggers.ts) already captured a reference to the
  // OLD array in its TriggerData when play.ts fired this seam — reassignment
  // here leaves that captured reference untouched, so a LATER skill in the
  // SAME queue still evaluates its `when` against the ORIGINAL target list.
  // This is the pinned ruling for a chained divert (base-set's
  // attack-divert): a second on-card-targeted producer freshly named as the
  // target by THIS retarget gets no second look within the same firing —
  // on-card-targeted fires exactly once per play, full stop. The "resolve"
  // stage below reads `this.targets` fresh on its own later proceed() tick,
  // so it picks up the reassignment correctly.
  retarget(card: number, from: PlayerId, to: PlayerId): void {
    if (this.card !== card)
      throw new Error(`retarget: card ${card} is not the play currently on the stack`);
    if (!this.targets.includes(from))
      throw new Error(`retarget: ${from} is not a current target of this play`);
    this.targets = this.targets.map((p) => (p === from ? to : p));
  }
  proceed(g: Game): void {
    if (this.stage === "start") {
      this.stage = "targeted";
      const inst = player(g.state, this.player_).hand.find(
        (c) => c.instanceId === this.card,
      );
      if (!inst) throw new Error("invariant: played card not in hand");
      this.inst = inst;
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
        defId: inst.defId,
        targets: this.targets,
      });
      fireTriggers(g, "before-card-played", {
        playedCard: { player: this.player_, card: inst, targets: this.targets },
      });
      return;
    }
    if (this.stage === "targeted") {
      this.stage = "resolve";
      // Fires unconditionally, even for a card a before-card-played trigger
      // already cancelled (mirrors after-card-played's unconditional fire,
      // which reports `cancelled` instead of skipping) — content that cares
      // checks ctx.inResolution itself (judgment-no-dodge does).
      fireTriggers(g, "on-card-targeted", {
        playedCard: { player: this.player_, card: this.inst!, targets: this.targets },
      });
      return;
    }
    if (this.stage === "resolve") {
      this.stage = "finish";
      // a before-card-played trigger may have cancelled the card by moving it
      // out of resolution; skip the effect in that case
      if (g.state.resolution.some((c) => c.instanceId === this.card)) {
        const def = g.registry.card(this.inst!.defId);
        guardContent(this.inst!.defId, "card-resolve", () =>
          def.resolve(
            makeEffectContext(g, this.player_, this.inst!.defId),
            this.targets,
            this.inst!,
          ),
        );
      } else {
        this.cancelled = true; // a before-card-played trigger cancelled it
      }
      return;
    }
    // discard only if the card is still mid-resolution (equipment/delayed
    // cards will have moved themselves to their destination zone)
    if (g.state.resolution.some((c) => c.instanceId === this.card))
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
        card: this.inst!,
        targets: this.targets,
        cancelled: this.cancelled,
      },
    });
  }
}
