import { describe, expect, it } from "vitest";
import { applyEvent, checkInvariants, initialState } from "../src/state.js";
import { seedRng } from "../src/rng.js";
import type { CardInstance } from "../src/events.js";
import { buildView } from "../src/view.js";

const card = (instanceId: number): CardInstance => ({
  instanceId,
  defId: "x-card",
  suit: "spade",
  rank: 5,
});

function freshState() {
  return initialState({
    players: [
      { id: "a", character: { id: "ch", maxHp: 4, faction: "ch-faction" } },
      { id: "b", character: { id: "ch", maxHp: 4, faction: "ch-faction" } },
    ],
    draw: [card(1), card(2)],
    rng: seedRng(1),
  });
}

// plays card 1 from a's hand into resolution, targeting b
function playCardOne(s: ReturnType<typeof freshState>) {
  applyEvent(s, { t: "cards-moved", cards: [1], from: { zone: "draw" }, to: { zone: "hand", owner: "a" }, reason: "draw" });
  applyEvent(s, { t: "cards-moved", cards: [1], from: { zone: "hand", owner: "a" }, to: { zone: "resolution" }, reason: "play" });
  applyEvent(s, { t: "card-played", player: "a", card: 1, defId: "x-card", targets: ["b"] });
}

describe("resolutionMeta", () => {
  it("starts empty", () => {
    expect(freshState().resolutionMeta).toEqual({});
  });

  it("records attribution on card-played and drops it when the card leaves resolution", () => {
    const s = freshState();
    playCardOne(s);
    expect(s.resolutionMeta[1]).toEqual({ playedBy: "a", targets: ["b"] });
    applyEvent(s, { t: "cards-moved", cards: [1], from: { zone: "resolution" }, to: { zone: "discard" }, reason: "after-play" });
    expect(s.resolutionMeta[1]).toBeUndefined();
  });

  it("does not alias the event's targets array", () => {
    const s = freshState();
    applyEvent(s, { t: "cards-moved", cards: [1], from: { zone: "draw" }, to: { zone: "hand", owner: "a" }, reason: "draw" });
    applyEvent(s, { t: "cards-moved", cards: [1], from: { zone: "hand", owner: "a" }, to: { zone: "resolution" }, reason: "play" });
    const targets = ["b"];
    applyEvent(s, { t: "card-played", player: "a", card: 1, defId: "x-card", targets });
    targets.push("a");
    expect(s.resolutionMeta[1]!.targets).toEqual(["b"]);
  });

  it("rejects an entry for a card that is not in the resolution zone", () => {
    const s = freshState();
    applyEvent(s, { t: "cards-moved", cards: [1], from: { zone: "draw" }, to: { zone: "hand", owner: "a" }, reason: "draw" });
    s.resolutionMeta[1] = { playedBy: "a", targets: [] };
    expect(() => checkInvariants(s)).toThrow(/resolutionMeta/);
  });
});

describe("PlayerView.resolution", () => {
  it("exposes attributed resolution entries in zone order", () => {
    const s = freshState();
    playCardOne(s);
    const v = buildView(s, "b", null);
    expect(v.resolution).toEqual([
      { card: card(1), playedBy: "a", targets: ["b"] },
    ]);
  });

  it("clones: mutating the view cannot touch state", () => {
    const s = freshState();
    playCardOne(s);
    const v = buildView(s, "a", null);
    v.resolution[0]!.targets.push("a");
    v.resolution[0]!.card.rank = 13;
    expect(s.resolutionMeta[1]!.targets).toEqual(["b"]);
    expect(s.resolution[0]!.rank).toBe(5);
  });

  it("meta-less resolution cards read as engine-moved (playedBy null)", () => {
    const s = freshState();
    applyEvent(s, { t: "cards-moved", cards: [2], from: { zone: "draw" }, to: { zone: "resolution" }, reason: "judgment" });
    const v = buildView(s, "a", null);
    expect(v.resolution).toEqual([{ card: card(2), playedBy: null, targets: [] }]);
  });
});
