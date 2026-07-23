// Exactly the timing points the engine fires today. on-judgment-revealed
// and after-judgment bracket a JudgmentFrame's verdict (see judgment.ts): the
// former lets a skill modify the revealed card before the verdict reads it,
// the latter lets a skill react to (or claim) the final card before whatever
// is left falls to discard. on-card-targeted fires exactly once per
// CardPlayFrame, right after the card-played event and before the card's own
// resolve runs (play.ts) — the seam base-set's judgment-no-dodge (horseman)
// uses to judge and, on a red verdict, lock a target out of responding to
// THIS play (see CardPlayFrame.responseLocked and ctx.ts's lockResponse/
// isResponseLocked). It fires unconditionally regardless of target count —
// a zero-target play (e.g. base-set's draw-two trick) still reaches this
// seam, with playedCard.targets simply an empty array. on-response-demanded
// fires from within ResponseWindowFrame (respond.ts), once per ASK
// ATTEMPT: immediately before the window is about to ask its CURRENT
// responder for each still-needed card — a pass re-fires it for the same
// card at the NEXT responder, and a window with no `demand` tag set still
// fires with demand undefined. It never fires for a responder skipped as
// already-dead (an auto-skip path never reaches this seam at all). The
// demand itself is opaque to the engine (ResponseWindowOptions.demand, a
// content-set tag — e.g. base-set's attack sets "dodge"); a skill bound
// here may open its OWN nested response window (a sub-poll) and, on an
// accepted contribution, call the payload's `satisfy` hook to answer the
// outer window's current ask as if the asked player had played it
// themselves. Base-set's lord-guard (the usurper's LEADER-gated skill) is
// the first consumer; see ctx.ts's RespondDemandPayload.
export type TimingPoint =
  | "before-card-played"
  | "on-card-targeted"
  | "after-card-played"
  | "before-damage-applied"
  | "after-damage-applied"
  | "on-death"
  | "on-phase-start"
  | "on-judgment-revealed"
  | "after-judgment"
  | "on-response-demanded";

import type { Game } from "./game.js";
import type { TriggerContext } from "./ctx.js";
import type { TriggerBinding } from "./content.js";
import { Frame } from "./frames.js";
import type { ChosenAction, QuestionContext } from "./questions.js";
import type { PlayerId } from "./events.js";
import { makeEffectContext } from "./ctx.js";
import { player } from "./state.js";
import { guardContent } from "./errors.js";
import { rotateClockwise } from "./rotate.js";

export type TriggerData = Partial<
  Pick<
    TriggerContext,
    "damage" | "playedCard" | "dying" | "phase" | "judgment" | "respond"
  >
>;

interface EligibleSkill {
  owner: PlayerId;
  skillId: string;
  binding: TriggerBinding;
  // set when this skill is granted by an equipped card rather than the
  // character sheet; carries the granting card's instanceId so the queue can
  // re-check the card is still equipped before firing
  viaEquip?: number;
}

// dedupe: optional once-per-skill guard whose lifetime belongs to the caller;
// DamageFrame scopes one to a damage event's before stage so redirect
// re-fires cannot double-fire skills that already got a natural look via
// mid-queue `when` re-evaluation (the payload is mutable, so a skill seated
// after a redirector sees the new target within the same queue pass).
export function fireTriggers(
  g: Game,
  at: TimingPoint,
  data: TriggerData,
  dedupe?: Set<string>,
): void {
  // Ordering is replay-critical: seat order starting from the turn's active
  // player (before the first turn: seat 0 — arbitrary but deterministic);
  // one character's skills fire in their skills-array order, then that
  // player's equipment-granted skills in equipment-zone order.
  const actor = g.state.turn?.active ?? g.state.players[0]!.id;
  const ordered = rotateClockwise(
    g.state.players.map((p) => p.id),
    actor,
  );
  const eligible: EligibleSkill[] = [];
  for (const pid of ordered) {
    const p = g.state.players.find((x) => x.id === pid)!;
    // the dying player's own deathrattle still fires on the on-death seam
    // (death is already announced; their cards are discarded after the seam)
    const dyingSelf = at === "on-death" && data.dying?.player === p.id;
    if (!p.alive && !dyingSelf) continue;
    for (const skillId of g.registry.character(p.character.id).skills) {
      const binding = g.registry
        .skill(skillId)
        .triggers?.find((b) => b.at === at);
      if (!binding) continue;
      eligible.push({ owner: p.id, skillId, binding });
    }
    // a granted skill stacks with a sheet copy of the same skill: both queue
    // (sheet first, then equipment-zone order) — intended and deterministic
    for (const c of p.equipment) {
      const granted = g.registry.card(c.defId).grantsSkill;
      if (!granted) continue;
      const binding = g.registry
        .skill(granted)
        .triggers?.find((b) => b.at === at);
      if (!binding) continue;
      eligible.push({ owner: p.id, skillId: granted, binding, viaEquip: c.instanceId });
    }
  }
  if (eligible.length > 0)
    g._push(new TriggerQueueFrame(at, eligible, data, dedupe));
}

// dedup identity of a queued skill INSTANCE. A sheet copy and an
// equipment-granted copy of the same skillId are distinct instances that
// both fire at one seam (pinned stacking semantics), so the granting card's
// instanceId is part of the key; within one dedupe scope each instance still
// fires at most once. Recorded the moment the item becomes eligible (forced
// effect about to run, or the offer question about to be asked — offer time,
// not answer time, so a re-fire cannot double-OFFER either). The binding's
// timing point is part of the key too — a skill id can now legitimately fire
// at more than one seam (multi-trigger SkillDef), so the binding is the
// dedupe unit, not the bare skill id (behavior-neutral today: the dedupe set
// is only ever passed to before-stage fires, see damage.ts).
function skillKey(item: EligibleSkill): string {
  const base = `${item.owner}:${item.skillId}@${item.binding.at}`;
  return item.viaEquip === undefined ? base : `${base}:eq${item.viaEquip}`;
}

class TriggerQueueFrame extends Frame {
  private idx = 0;
  constructor(
    private at: TimingPoint,
    private queue: EligibleSkill[],
    private data: TriggerData,
    // caller-owned once-per-skill set; see fireTriggers
    private dedupe?: Set<string>,
  ) {
    super();
  }

  private ctxFor(g: Game, owner: PlayerId, contentId: string): TriggerContext {
    return { ...makeEffectContext(g, owner, contentId), owner, ...this.data };
  }

  // the granting card left the wearer's equipment zone between the offer
  // and the answer (or between enqueue and dequeue): the skill's source is
  // gone, so it fizzles instead of firing
  private grantGone(g: Game, item: EligibleSkill): boolean {
    return (
      item.viaEquip !== undefined &&
      !player(g.state, item.owner).equipment.some(
        (c) => c.instanceId === item.viaEquip,
      )
    );
  }

  // display-only question context for a skill offer, derived from whatever
  // payload this queue carries; built at ask time so a mutated damage
  // payload (redirects, reductions) is reported as it currently stands
  private offerContext(g: Game): QuestionContext | undefined {
    const d = this.data;
    if (d.damage)
      return {
        card: d.damage.card,
        source: d.damage.source ?? undefined,
        targets: [d.damage.target],
        amount: d.damage.amount,
        via: d.damage.redirected?.by,
      };
    if (d.playedCard)
      return {
        card: d.playedCard.card,
        source: d.playedCard.player,
        targets: [...d.playedCard.targets],
      };
    if (d.dying) return { targets: [d.dying.player] };
    if (d.respond) return { targets: [d.respond.to], needed: d.respond.count };
    if (d.judgment)
      // re-resolved from state, not cached: a modify skill earlier in this
      // same seam's queue may have already reassigned judgment.card (the
      // JudgmentPayload idiom — see ctx.ts), and a claim skill on a LATER
      // after-judgment offer may have already moved the card out of
      // resolution entirely, in which case `card` is correctly omitted.
      return {
        card: g.state.resolution.find((c) => c.instanceId === d.judgment!.card),
        source: d.judgment.player,
      };
    return undefined;
  }

  proceed(g: Game, answer?: ChosenAction): void {
    if (answer && answer.type === "choose") {
      const item = this.queue[this.idx]!;
      this.idx++;
      // only grantGone is re-checked here: nothing runs between the offer and
      // its answer today (submit is the sole entry point), so the alive/when
      // results from the dequeue check still hold; the guard is kept as
      // forward-compatible defense should future seams mutate mid-question
      if (answer.value === "yes" && !this.grantGone(g, item))
        guardContent(item.skillId, "skill-effect", () =>
          item.binding.effect(this.ctxFor(g, item.owner, item.skillId)),
        );
      return; // effect may have pushed frames; run them, then continue queue
    }
    while (this.idx < this.queue.length) {
      const item = this.queue[this.idx]!;
      const dyingSelf =
        this.at === "on-death" && this.data.dying?.player === item.owner;
      if (!player(g.state, item.owner).alive && !dyingSelf) {
        this.idx++;
        continue;
      }
      if (this.grantGone(g, item)) {
        this.idx++;
        continue; // the granting card left the slot mid-queue
      }
      // already fired (or offered) for this dedupe scope — e.g. an earlier
      // trigger pass of the same damage event, before a redirect re-fire
      if (this.dedupe?.has(skillKey(item))) {
        this.idx++;
        continue;
      }
      const ctx = this.ctxFor(g, item.owner, item.skillId);
      if (!guardContent(item.skillId, "skill-when", () => item.binding.when(ctx))) {
        this.idx++;
        continue;
      }
      if (item.binding.forced) {
        this.idx++;
        this.dedupe?.add(skillKey(item));
        guardContent(item.skillId, "skill-effect", () => item.binding.effect(ctx));
        return; // let any pushed frames run before the next trigger
      }
      // on-death caveat: an optional (non-forced) on-death skill owned by the
      // dying player would prompt that dead player's agent here. No loaded
      // content defines one yet (every on-death skill shipped so far is
      // forced); whether to prompt, auto-fire, or skip is deliberately
      // deferred until such a skill exists.
      this.dedupe?.add(skillKey(item)); // offer time: no double-offer on re-fire
      g._ask(this, {
        id: g._nextQuestionId(),
        to: item.owner,
        kind: "skill-offer",
        prompt: `skill.${item.skillId}.offer`,
        context: this.offerContext(g),
        options: [
          { id: "yes", label: "opt.yes", action: { type: "choose", value: "yes" } },
          // literal id "no" is load-bearing: the server's PassPreferringAgent keys its disconnect-decline on it; renaming would silently degrade the fallback to a random pick on offers
          { id: "no", label: "opt.no", action: { type: "choose", value: "no" } },
        ],
      });
      return;
    }
    g._pop(this);
  }
}
