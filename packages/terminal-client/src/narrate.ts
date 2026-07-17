import type { PlayerView } from "@opencards/server";
import { cardLabel } from "./render.js";

// Stateful play-by-play over successive view snapshots, shared verbatim by
// the human terminal client and the agent bridge so both read the same
// story. While a card resolves, new discard-pile entries print nested under
// it — the fix for the dodge-before-attack pile-order confusion. The
// "(after seat-N)" tag is sequence, not authorship: a forced discard moves
// the victim's card after the chooser's action.
export class Narrator {
  private started = false;
  private discardSeen = 0;
  private prevPendingTo: string | null = null;
  private prevResolution: { id: number; label: string }[] = [];
  // seat player id -> instance ids currently equipped, so a later addition
  // can be told apart from what was already on the table
  private prevEquip = new Map<string, Set<number>>();

  update(v: PlayerView): string[] {
    const lines: string[] = [];
    const pile = v.discardPile;
    if (!this.started) {
      this.started = true; // resuming mid-game: skip the history dump
      this.remember(v);
      return lines;
    }
    if (pile.length < this.discardSeen) {
      lines.push(">> discard pile reshuffled into the draw pile");
      this.discardSeen = 0;
    }
    const nowIds = new Set(v.resolution.map((r) => r.card.instanceId));
    const done = this.prevResolution.filter((p) => !nowIds.has(p.id));
    const doneIds = new Set(done.map((f) => f.id));
    // the discard-pile diff prints before the finished line: a response
    // card can land in the pile in the same update that closes out the
    // resolution it answered (no intermediate view in between), and the
    // thing that was responded to should read after the response.
    for (const c of pile.slice(this.discardSeen)) {
      if (doneIds.has(c.instanceId)) continue; // covered by its finished line
      const after = this.prevPendingTo ? ` (after ${this.prevPendingTo})` : "";
      lines.push(
        v.resolution.length > 0
          ? `     - ${cardLabel(c)}${after}`
          : `>> discard: ${cardLabel(c)}${after}`,
      );
    }
    for (const f of done) lines.push(`>> finished: ${f.label}`);
    const prevIds = new Set(this.prevResolution.map((p) => p.id));
    v.resolution.forEach((r, i) => {
      if (prevIds.has(r.card.instanceId)) return;
      const tgt = r.targets.length ? ` -> ${r.targets.join(",")}` : "";
      lines.push(`>> ${"  ".repeat(i)}resolving: ${cardLabel(r.card)} by ${r.playedBy ?? "?"}${tgt}`);
    });
    // equipment additions only: removals usually surface as a discard line
    // above, but a stolen card moves straight to the thief's hidden hand and
    // vanishes silently — narrating those non-discard departures is a
    // recorded follow-up.
    for (const s of v.seats) {
      const prev = this.prevEquip.get(s.player);
      for (const c of s.equipment) {
        if (prev?.has(c.instanceId)) continue;
        lines.push(`>> equip: ${cardLabel(c)} (${s.player})`);
      }
    }
    this.remember(v);
    return lines;
  }

  private remember(v: PlayerView): void {
    this.discardSeen = v.discardPile.length;
    this.prevResolution = v.resolution.map((r) => ({ id: r.card.instanceId, label: cardLabel(r.card) }));
    this.prevPendingTo = v.pending?.to ?? null;
    this.prevEquip = new Map(v.seats.map((s) => [s.player, new Set(s.equipment.map((c) => c.instanceId))]));
  }
}
