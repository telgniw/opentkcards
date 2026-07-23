import type { CardInstance, PlayerId, PlayerView } from "@opencards/server";

// Port of the terminal client's Narrator (packages/terminal-client/src/
// narrate.ts) with the card-label function injected. While a card
// resolves, new discard-pile entries print nested under it; the
// "(after seat-N)" tag is sequence, not authorship.
//
// nameOf resolves a player id to its display name (e.g. character name)
// for the "resolving: <card> by <name> -> <name>" line. It defaults to the
// identity function, so a plain `new Narrator(cardLabel)` still prints
// seat-N — which is exactly what the terminal client's own (separate)
// Narrator does, and what existing callers here keep getting unless they
// opt in. The web client opts in by passing a nameOf that reads through
// the *current* view's seats (characters are dealt once and held for the
// whole game, but the resolver still needs the live view to know who is
// in which seat) — see state.ts's useGame, which keeps a ref to the latest
// view and refreshes it before every narratorRef.current.update() call.
export class Narrator {
  private started = false;
  private discardSeen = 0;
  private prevPendingTo: string | null = null;
  private prevResolution: { id: number; label: string }[] = [];
  private prevEquip = new Map<string, Set<number>>();

  constructor(
    private cardLabel: (c: CardInstance) => string,
    private nameOf: (id: PlayerId) => string = (id) => id,
  ) {}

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
    for (const c of pile.slice(this.discardSeen)) {
      if (doneIds.has(c.instanceId)) continue; // covered by its finished line
      const after = this.prevPendingTo ? ` (after ${this.nameOf(this.prevPendingTo)})` : "";
      lines.push(
        v.resolution.length > 0
          ? `     - ${this.cardLabel(c)}${after}`
          : `>> discard: ${this.cardLabel(c)}${after}`,
      );
    }
    for (const f of done) lines.push(`>> finished: ${f.label}`);
    const prevIds = new Set(this.prevResolution.map((p) => p.id));
    v.resolution.forEach((r, i) => {
      if (prevIds.has(r.card.instanceId)) return;
      const tgt = r.targets.length ? ` -> ${r.targets.map((p) => this.nameOf(p)).join(",")}` : "";
      lines.push(
        `>> ${"  ".repeat(i)}resolving: ${this.cardLabel(r.card)} by ${r.playedBy ? this.nameOf(r.playedBy) : "?"}${tgt}`,
      );
    });
    for (const s of v.seats) {
      const prev = this.prevEquip.get(s.player);
      for (const c of s.equipment) {
        if (prev?.has(c.instanceId)) continue;
        lines.push(`>> equip: ${this.cardLabel(c)} (${this.nameOf(s.player)})`);
      }
    }
    this.remember(v);
    return lines;
  }

  private remember(v: PlayerView): void {
    this.discardSeen = v.discardPile.length;
    this.prevResolution = v.resolution.map((r) => ({ id: r.card.instanceId, label: this.cardLabel(r.card) }));
    this.prevPendingTo = v.pending?.to ?? null;
    this.prevEquip = new Map(v.seats.map((s) => [s.player, new Set(s.equipment.map((c) => c.instanceId))]));
  }
}
