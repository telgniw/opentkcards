import { describe, expect, it } from "vitest";
import { characters } from "../src/characters.js";
import { CHARACTER } from "../src/ids.js";

const FACTIONS = new Set(["north", "west", "east", "neutral"]);

describe("character factions (public data)", () => {
  it("every character's faction is one of the content-defined factions", () => {
    for (const c of characters) expect(FACTIONS.has(c.faction)).toBe(true);
  });

  // Exact pin: extend this table as new characters land in later tasks.
  it("pins each character's faction", () => {
    const factionById = Object.fromEntries(characters.map((c) => [c.id, c.faction]));
    expect(factionById).toEqual({
      [CHARACTER.usurper]: "north",
      [CHARACTER.schemer]: "north",
      [CHARACTER.prodigy]: "north",
      [CHARACTER.berserker]: "west",
      [CHARACTER.reaver]: "west",
      [CHARACTER.artificer]: "west",
      [CHARACTER.horseman]: "west",
      [CHARACTER.deflector]: "east",
      [CHARACTER.abstainer]: "east",
      [CHARACTER.warlord]: "neutral",
      [CHARACTER.avenger]: "north",
      [CHARACTER.raider]: "north",
      [CHARACTER.admiral]: "east",
      [CHARACTER.sovereign]: "east",
    });
  });
});
