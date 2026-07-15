import { describe, expect, it } from "vitest";
import { cardLabel, describeContext, nameResolver, optionDetail, SUIT, suitColor } from "../src/context.js";
import { mkCard, mkView } from "./helpers.js";

// Stub resolver used where the test only cares that ids are routed through
// nameOf, not the real char.<id> label table.
const nameOf = (id: string): string => id.toUpperCase();

describe("cardLabel", () => {
  it("labels through the table with a suit glyph and rank", () => {
    expect(cardLabel(mkCard(9, "attack", "club", 9))).toBe("Attack ♣9");
    expect(cardLabel(mkCard(2, "heal", "heart", 4))).toBe("Heal ♥4");
  });
  it("suit glyphs and colors", () => {
    expect(SUIT.spade).toBe("♠");
    expect(suitColor("diamond")).toBe("red");
    expect(suitColor("club")).toBe("black");
  });
});

describe("describeContext", () => {
  it("renders card, source, targets, via, needed, amount, routing ids through nameOf", () => {
    const line = describeContext(
      {
        card: mkCard(17, "attack", "club", 9),
        source: "seat-0",
        targets: ["seat-3"],
        via: "seat-2",
        needed: 1,
        amount: 1,
      },
      nameOf,
    );
    expect(line).toBe("Attack ♣9 by SEAT-0 → SEAT-3 · via SEAT-2 · need 1 · damage 1");
  });
  it("handles cardless contexts and returns null when empty", () => {
    expect(describeContext({ needed: 2 }, nameOf)).toBe("need 2");
    expect(describeContext({}, nameOf)).toBeNull();
    expect(describeContext(undefined, nameOf)).toBeNull();
  });
});

describe("nameResolver", () => {
  it("resolves a player id to its character label via the view's seats", () => {
    const v = mkView();
    const resolve = nameResolver(v);
    expect(resolve("seat-0")).toBe("Warlord");
    expect(resolve("seat-2")).toBe("Deflector");
  });
  it("falls back to the raw id when the seat is unknown", () => {
    expect(nameResolver(mkView())("seat-9")).toBe("seat-9");
  });
});

describe("optionDetail", () => {
  const v = mkView({ yourHand: [mkCard(5, "dodge", "diamond", 11)] });
  it("shows the physical card for play and respond actions, routing targets through nameOf", () => {
    expect(optionDetail(v, { type: "respond-card", card: 5 }, nameOf)).toBe("Dodge ♦11");
    expect(optionDetail(v, { type: "play-card", card: 5, targets: ["seat-2"] }, nameOf)).toBe("Dodge ♦11 → SEAT-2");
    expect(optionDetail(v, { type: "respond-card", card: 99 }, nameOf)).toBe("#99");
  });
  it("is null for pass and choose (their labels carry the meaning)", () => {
    expect(optionDetail(v, { type: "pass" }, nameOf)).toBeNull();
    expect(optionDetail(v, { type: "choose", value: "x" }, nameOf)).toBeNull();
  });
});
