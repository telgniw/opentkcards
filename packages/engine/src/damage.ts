import { Frame } from "./frames.js";
import type { Game } from "./game.js";
import type { CardInstance, PlayerId } from "./events.js";
import type { DamagePayload } from "./ctx.js";
import { makeDeathContext } from "./ctx.js";
import type { ChosenAction } from "./questions.js";
import { fireTriggers } from "./triggers.js";
import { player } from "./state.js";
import { guardContent } from "./errors.js";
import { modifiersOf } from "./distance.js";
import { stateReaders } from "./readers.js";
import { rotateClockwise } from "./rotate.js";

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
      const preHp = t.hp;
      const delta = -this.damage.amount;
      g._emit({
        t: "hp-changed",
        player: t.id,
        delta,
        hp: Math.max(0, t.hp + delta),
      });
      this.damage.applied = true;
      if (t.hp <= 0) {
        // deficit: heals needed to climb back to 1 hp (state hp is clamped at
        // 0, so depth below zero lives here, not in state)
        const deficit = this.damage.amount - preHp + 1;
        if (g.registry.hasRescueCards())
          g._push(
            new RescueFrame(
              t.id,
              deficit,
              this.damage.source,
              this.damage.card,
              this.damage.redirected?.by,
            ),
          );
        else handleDeath(g, t.id, this.damage.source);
      }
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

// Rescue contribution value for `contributor`'s current play toward
// `dying`'s deficit: 1 by default. `dying`'s own StatModifiers.
// rescueValueWithSameFaction (carried by one of their character skills or
// equipment — see modifiersOf in distance.ts) adds its bonus when the
// contributor shares the dying player's faction — the classic LORD-skill
// mechanic (e.g. base-set's sovereign: another EAST character's heal counts
// +1 while the sovereign's player holds the leader role). The dying
// player's own contribution is excluded up front, before any modifier is
// even consulted, so a self-heal can never accidentally double-count.
export function rescueValue(g: Game, dying: PlayerId, contributor: PlayerId): number {
  if (contributor === dying) return 1;
  const readers = stateReaders(g);
  if (readers.factionOf(contributor) !== readers.factionOf(dying)) return 1;
  let value = 1;
  for (const m of modifiersOf(g.state, g.registry, dying)) {
    const rule = m.rescueValueWithSameFaction;
    if (!rule) continue;
    if (rule.gateRole !== undefined && readers.roleOf(dying) !== rule.gateRole) continue;
    value += rule.bonus;
  }
  return value;
}

export class RescueFrame extends Frame {
  // responders cycle in seat order starting at the dying player; each may
  // play multiple rescue cards (re-asked until they pass or the save lands)
  private order: PlayerId[] = [];
  private idx = 0;
  constructor(
    private dying: PlayerId,
    private deficit: number,
    private killer: PlayerId | null,
    private card?: CardInstance,
    private via?: PlayerId,
  ) {
    super();
  }

  proceed(g: Game, answer?: ChosenAction): void {
    if (this.order.length === 0) {
      const ps = g.state.players;
      const rotated = rotateClockwise(ps.map((p) => p.id), this.dying);
      for (const pid of rotated) {
        const p = ps.find((x) => x.id === pid)!;
        if (p.alive) this.order.push(p.id);
      }
    }
    if (answer) {
      if (answer.type === "respond-card") {
        const responder = this.order[this.idx]!;
        g._emit({
          t: "cards-moved",
          cards: [answer.card],
          from: { zone: "hand", owner: responder },
          to: { zone: "discard" },
          reason: "rescue",
        });
        this.deficit -= rescueValue(g, this.dying, responder);
        if (this.deficit <= 0) {
          g._emit({ t: "hp-changed", player: this.dying, delta: 1, hp: 1 });
          g._pop(this);
          return; // saved: nothing death-related fires
        }
        // fall through: re-ask the same responder
      } else {
        this.idx++;
      }
    }
    while (this.idx < this.order.length) {
      const responder = this.order[this.idx]!;
      const p = player(g.state, responder);
      if (!p.alive) {
        this.idx++;
        continue;
      }
      const cards = p.hand.filter(
        (c) => g.registry.card(c.defId).rescue === true,
      );
      g._ask(this, {
        id: g._nextQuestionId(),
        to: responder,
        kind: "rescue-window",
        prompt: "q.rescue-dying",
        context: {
          card: this.card,
          source: this.killer ?? undefined,
          targets: [this.dying],
          needed: this.deficit,
          via: this.via,
        },
        options: [
          ...cards.map((c) => ({
            id: `respond:${c.instanceId}`,
            label: `card.${c.defId}`,
            action: { type: "respond-card" as const, card: c.instanceId },
          })),
          { id: "pass", label: "opt.pass", action: { type: "pass" as const } },
        ],
      });
      return;
    }
    // pop BEFORE handleDeath: it pushes cleanup + trigger frames
    g._pop(this);
    handleDeath(g, this.dying, this.killer);
  }
}

function handleDeath(g: Game, dead: PlayerId, killer: PlayerId | null): void {
  const p = player(g.state, dead);
  g._emit({ t: "player-died", player: dead, role: p.role?.id ?? null });
  // The cleanup frame is pushed FIRST so the on-death trigger queue lands
  // above it: deathrattles run with the dying player's zones intact, then
  // cleanup discards them and the mode delivers its verdict.
  g._push(new DeathCleanupFrame(dead, killer));
  fireTriggers(g, "on-death", { dying: { player: dead } });
}

class DeathCleanupFrame extends Frame {
  constructor(
    private dead: PlayerId,
    private killer: PlayerId | null,
  ) {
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
      g.registry
        .mode(g.modeId)
        .onDeath(makeDeathContext(g, this.dead, this.killer, g.modeId), this.dead),
    );
    if (result)
      g._emit({ t: "game-ended", winners: result.winners, reason: "mode" });
  }
}
