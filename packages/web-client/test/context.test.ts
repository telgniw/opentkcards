import { describe, expect, it } from "vitest";
import { cardLabel, describeContext, optionDetail, SUIT, suitColor } from "../src/context.js";
import { mkCard, mkView } from "./helpers.js";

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
  it("renders card, source, targets, via, needed, amount", () => {
    const line = describeContext({
      card: mkCard(17, "attack", "club", 9),
      source: "seat-0",
      targets: ["seat-3"],
      via: "seat-2",
      needed: 1,
      amount: 1,
    });
    expect(line).toBe("Attack ♣9 by seat-0 → seat-3 · via seat-2 · need 1 · damage 1");
  });
  it("handles cardless contexts and returns null when empty", () => {
    expect(describeContext({ needed: 2 })).toBe("need 2");
    expect(describeContext({})).toBeNull();
    expect(describeContext(undefined)).toBeNull();
  });
});

describe("optionDetail", () => {
  const v = mkView({ yourHand: [mkCard(5, "dodge", "diamond", 11)] });
  it("shows the physical card for play and respond actions", () => {
    expect(optionDetail(v, { type: "respond-card", card: 5 })).toBe("Dodge ♦11");
    expect(optionDetail(v, { type: "play-card", card: 5, targets: ["seat-2"] })).toBe("Dodge ♦11 → seat-2");
    expect(optionDetail(v, { type: "respond-card", card: 99 })).toBe("#99");
  });
  it("is null for pass and choose (their labels carry the meaning)", () => {
    expect(optionDetail(v, { type: "pass" })).toBeNull();
    expect(optionDetail(v, { type: "choose", value: "x" })).toBeNull();
  });
});
