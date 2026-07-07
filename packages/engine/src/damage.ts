import { Frame } from "./frames.js";
import type { Game } from "./game.js";
import type { CardInstance, PlayerId } from "./events.js";
import type { DamagePayload } from "./ctx.js";
import { fireTriggers } from "./triggers.js";
import { player } from "./state.js";
import { guardContent } from "./errors.js";

export class DamageFrame extends Frame {
  private stage: "before" | "apply" | "after" = "before";
  // Mutable by design: before-damage-applied triggers receive this object by
  // reference and may modify amount/target (the modification window). The
  // apply stage re-reads it, and sets `applied` iff damage actually landed —
  // after-damage skills use that to tell landed damage from a no-op frame.
  readonly damage: DamagePayload;
  // players the before-damage-applied seam has already been fired for, keyed
  // by the target they were fired as. Breaks redirect cycles: once a player
  // has had its turn as the target, a later redirect back onto it applies
  // without asking again.
  private visitedTargets = new Set<PlayerId>();
  // once-per-skill dedup spanning ALL before-stage trigger passes of this one
  // damage event: a skill that already fired naturally (mid-queue, after the
  // payload mutated) must not fire again on the redirect re-fire. Before
  // stage only; the after stage fires exactly once and needs no dedup.
  private firedSkills = new Set<string>();
  constructor(
    source: PlayerId | null,
    target: PlayerId,
    amount: number,
    card?: CardInstance,
  ) {
    super();
    this.damage = { source, target, amount, applied: false, card };
  }

  proceed(g: Game): void {
    if (this.stage === "before") {
      this.stage = "apply";
      this.visitedTargets.add(this.damage.target);
      fireTriggers(
        g,
        "before-damage-applied",
        { damage: this.damage },
        this.firedSkills,
      );
      return; // triggers may have pushed frames; they run first
    }
    if (this.stage === "apply") {
      // a before trigger may have redirected the damage: give the new
      // target's before-damage triggers their turn, once per player
      if (!this.visitedTargets.has(this.damage.target)) {
        this.visitedTargets.add(this.damage.target);
        fireTriggers(
          g,
          "before-damage-applied",
          { damage: this.damage },
          this.firedSkills,
        );
        return;
      }
      this.stage = "after";
      const t = player(g.state, this.damage.target);
      // no-op damage (dead target / zeroed amount) still reaches the after
      // stage; applied stays false so skills can filter
      if (!t.alive || this.damage.amount <= 0) return;
      g._emit({
        t: "damage-applied",
        source: this.damage.source,
        target: this.damage.target,
        amount: this.damage.amount,
      });
      const delta = -this.damage.amount;
      g._emit({
        t: "hp-changed",
        player: t.id,
        delta,
        hp: Math.max(0, t.hp + delta),
      });
      this.damage.applied = true;
      if (t.hp <= 0) handleDeath(g, t.id);
      return;
    }
    // Contract: after-damage-applied fires whenever the frame reaches this
    // stage, including no-op damage (applied=false). A game-ending blow skips
    // it entirely: the pump clears the stack on finished.
    // pop BEFORE firing: fireTriggers pushes a frame, and _pop asserts top
    g._pop(this);
    fireTriggers(g, "after-damage-applied", { damage: this.damage });
  }
}

function handleDeath(g: Game, dead: PlayerId): void {
  const p = player(g.state, dead);
  g._emit({ t: "player-died", player: dead, role: p.role?.id ?? null });
  // The cleanup frame is pushed FIRST so the on-death trigger queue lands
  // above it: deathrattles run with the dying player's zones intact, then
  // cleanup discards them and the mode delivers its verdict.
  g._push(new DeathCleanupFrame(dead));
  fireTriggers(g, "on-death", { dying: { player: dead } });
}

class DeathCleanupFrame extends Frame {
  constructor(private dead: PlayerId) {
    super();
  }
  proceed(g: Game): void {
    g._pop(this);
    const p = player(g.state, this.dead);
    for (const zone of ["hand", "equipment", "delayed"] as const) {
      const cards = p[zone].map((c) => c.instanceId);
      if (cards.length > 0)
        g._emit({
          t: "cards-moved",
          cards,
          from: { zone, owner: this.dead },
          to: { zone: "discard" },
          reason: "death",
        });
    }
    const result = guardContent(g.modeId, "mode-on-death", () =>
      g.registry.mode(g.modeId).onDeath(g.state, this.dead),
    );
    if (result)
      g._emit({ t: "game-ended", winners: result.winners, reason: "mode" });
  }
}
