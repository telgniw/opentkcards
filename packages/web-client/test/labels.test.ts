import { afterEach, describe, expect, it, vi } from "vitest";
import { applyPack, EN, fetchPack, has, resetLabels, t } from "../src/labels.js";

afterEach(() => {
  resetLabels();
  vi.restoreAllMocks();
});

describe("t", () => {
  it("returns the English value for a known key", () => {
    expect(t("opt.pass")).toBe("Pass");
    expect(t("card.attack")).toBe("Attack");
  });

  it("renders seat.* keys as the bare player id", () => {
    expect(t("seat.seat-3")).toBe("seat-3");
  });

  it("returns the raw key for a missing key and warns only once", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(t("q.not-a-key")).toBe("q.not-a-key");
    expect(t("q.not-a-key")).toBe("q.not-a-key");
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("covers every wire key the engine and base set emit", () => {
    // static prompts and options observed on the wire (see spec)
    const wire = [
      "q.play-or-pass", "q.discard-to-limit", "q.duel-attack",
      "q.rescue-dying", "q.respond-dodge", "q.respond-negate",
      "q.respond-attack", "q.activate-again", "q.give-card",
      "q.pick-heart", "q.pick-transfer-target", "q.pick-zone",
      "q.pick-replace-judgment", "q.judged-retaliation", "q.pick-discard",
      "q.pick-raid-target", "q.guard-dodge",
      "q.pick-divert-cost", "q.pick-divert-target",
      "q.attack-toll", "q.pick-toll-cost",
      "opt.yes", "opt.no", "opt.pass", "opt.discard-two", "opt.take-damage",
      "opt.stop-raid", "opt.pay-toll", "opt.void-toll",
      "zone.hand",
    ];
    for (const k of wire) expect(EN[k], k).toBeDefined();
    // dynamic families: one representative each
    expect(EN["card.attack"]).toBeDefined();
    expect(EN["skill.damage-redirect.offer"]).toBeDefined();
    expect(EN["char.warlord"]).toBeDefined();
    expect(EN["role.traitor"]).toBeDefined();
    // T7 riders: replace-judgment/claim-judgment (T6) had no labels until
    // now, plus judgment-no-dodge (T7) itself
    expect(EN["skill.replace-judgment.offer"]).toBeDefined();
    expect(EN["skill.claim-judgment.offer"]).toBeDefined();
    expect(EN["skill.judgment-no-dodge.offer"]).toBeDefined();
    // Task 9 (avenger): judged-retaliation itself, plus the new character
    expect(EN["skill.judged-retaliation.offer"]).toBeDefined();
    expect(EN["char.avenger"]).toBeDefined();
    // Task 10 (raider): draw-raid itself, plus the new character
    expect(EN["skill.draw-raid.offer"]).toBeDefined();
    expect(EN["char.raider"]).toBeDefined();
    // Task 11 (admiral): draw-plus-one itself, plus the new character
    expect(EN["skill.draw-plus-one.offer"]).toBeDefined();
    expect(EN["char.admiral"]).toBeDefined();
    // Task 8 (usurper's lord-guard): the skill offer plus the guard sub-poll
    // prompt; char.usurper already existed
    expect(EN["skill.lord-guard.offer"]).toBeDefined();
    expect(EN["q.guard-dodge"]).toBeDefined();
    // spades-as-hearts (deflector's suit-view modifier): a pure data
    // modifier like rescue-boost/attack-toll below — never offered, so it
    // carries no .offer key either
    expect(EN["skill.spades-as-hearts"]).toBeDefined();
    // Task 12 (sovereign's rescue-boost): a pure data modifier, never
    // offered — no .offer key exists for it (unlike every skill above) —
    // plus the new character
    expect(EN["skill.rescue-boost"]).toBeDefined();
    expect(EN["char.sovereign"]).toBeDefined();
    // Task 13 (diverter's attack-divert): the skill offer plus its two pick
    // prompts (already covered by the `wire` array above), plus the new
    // character
    expect(EN["skill.attack-divert.offer"]).toBeDefined();
    expect(EN["char.diverter"]).toBeDefined();
    // Task 14 (idler's attack-toll): FORCED, so — like rescue-boost above —
    // it carries no .offer key; its choose prompt and option keys are
    // already covered by the `wire` array above. Plus the new character,
    // the LAST of the C3 roster.
    expect(EN["skill.attack-toll"]).toBeDefined();
    expect(EN["char.idler"]).toBeDefined();
  });

  it("ships no card name slots in English (Plan A)", () => {
    for (const k of Object.keys(EN)) expect(k.endsWith(".name")).toBe(false);
  });
});

describe("applyPack", () => {
  it("overlays known keys and accepts card name slots", () => {
    const warnings = applyPack({ "card.attack": "X", "card.attack.name": "Y" });
    expect(warnings).toEqual([]);
    expect(t("card.attack")).toBe("X");
    expect(has("card.attack.name")).toBe(true);
    expect(t("card.attack.name")).toBe("Y");
  });

  it("warns and ignores unknown keys and non-string values", () => {
    const warnings = applyPack({ "nope.key": "v", "card.attack": 7 });
    expect(warnings).toHaveLength(2);
    expect(t("card.attack")).toBe("Attack"); // unchanged
    expect(has("nope.key")).toBe(false);
  });

  it("rejects a non-object pack wholesale", () => {
    expect(applyPack([1, 2])).toEqual(["label pack ignored: not a JSON object"]);
    expect(applyPack("hi")).toEqual(["label pack ignored: not a JSON object"]);
  });
});

describe("fetchPack", () => {
  it("applies a fetched pack", async () => {
    const fake = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ "card.attack.name": "Z" }), { status: 200 }),
    );
    await fetchPack(fake as unknown as typeof fetch);
    expect(fake).toHaveBeenCalledWith("labels.json");
    expect(t("card.attack.name")).toBe("Z");
  });

  it("silently keeps English on 404 and on unparsable bodies", async () => {
    await fetchPack(vi.fn().mockResolvedValue(new Response("", { status: 404 })) as unknown as typeof fetch);
    await fetchPack(vi.fn().mockResolvedValue(new Response("not json", { status: 200 })) as unknown as typeof fetch);
    expect(t("card.attack")).toBe("Attack");
  });
});
