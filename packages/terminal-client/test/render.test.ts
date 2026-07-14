import { describe, expect, it } from "vitest";
import { describeContext, renderQuestion, renderView } from "../src/render.js";
import { mkCard, mkView } from "./helpers.js";

describe("renderView resolution block", () => {
  it("shows attributed resolving cards, nested by stack depth", () => {
    const v = mkView({
      resolution: [
        { card: mkCard(17, "attack"), playedBy: "seat-0", targets: ["seat-2"] },
        { card: mkCard(33, "trick-negate", "spade", 1), playedBy: null, targets: [] },
      ],
    });
    const out = renderView(v);
    expect(out).toContain("resolving: attack#17(club9) by seat-0 -> seat-2");
    expect(out).toContain("  resolving: trick-negate#33(spade1) by ?");
  });
});

describe("describeContext", () => {
  it("renders card, source, targets, via, needed, and amount", () => {
    expect(
      describeContext({
        card: mkCard(17, "attack"),
        source: "seat-0",
        targets: ["seat-3"],
        via: "seat-2",
        needed: 1,
        amount: 1,
      }),
    ).toBe("  about: attack#17(club9) by seat-0 -> seat-3 | via seat-2 | need 1 | damage 1");
  });

  it("renders card-less contexts and returns null for empty ones", () => {
    expect(describeContext({ targets: ["seat-1"], needed: 2 })).toBe("  about: -> seat-1 | need 2");
    expect(describeContext(undefined)).toBeNull();
  });
});

describe("renderQuestion", () => {
  it("includes the about line and physical cards in options", () => {
    const v = mkView({
      pending: {
        to: "seat-0",
        question: {
          id: "q9",
          to: "seat-0",
          kind: "response-window",
          prompt: "q.respond-dodge",
          context: { card: mkCard(17, "attack"), source: "seat-2", targets: ["seat-0"], needed: 1 },
          options: [
            { id: "respond:5", label: "card.dodge", action: { type: "respond-card", card: 5 } },
            { id: "pass", label: "opt.pass", action: { type: "pass" } },
          ],
        },
      },
    });
    const out = renderQuestion(v)!;
    expect(out).toContain("q.respond-dodge (response-window)");
    expect(out).toContain("about: attack#17(club9) by seat-2 -> seat-0 | need 1");
    expect(out).toContain("[1] card.dodge (respond dodge#5(heart2))");
    expect(out).toContain("[2] opt.pass (pass)");
  });

  it("renders targeted play-card and choose option details", () => {
    const v = mkView({
      yourHand: [mkCard(7, "attack", "spade", 9)],
      pending: {
        to: "seat-0",
        question: {
          id: "q10",
          to: "seat-0",
          kind: "play-phase-action",
          prompt: "q.play-phase",
          options: [
            { id: "play:7", label: "card.attack", action: { type: "play-card", card: 7, targets: ["seat-2"] } },
            { id: "choose:yes", label: "opt.yes", action: { type: "choose", value: "yes" } },
          ],
        },
      },
    });
    const out = renderQuestion(v)!;
    expect(out).toContain("[1] card.attack (play attack#7(spade9) -> seat-2)");
    expect(out).toContain("[2] opt.yes (choose yes)");
  });
});
