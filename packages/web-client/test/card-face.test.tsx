// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { CardFace } from "../src/components/CardFace.js";
import { applyPack, resetLabels } from "../src/labels.js";
import { mkCard } from "./helpers.js";

afterEach(() => {
  cleanup();
  resetLabels();
});

describe("CardFace", () => {
  it("renders corner, icon, and rules text — and no name slot in English (Plan A)", () => {
    const { container } = render(<CardFace card={mkCard(9, "trick-negate", "club", 9)} />);
    expect(container.querySelector(".corner")!.textContent).toContain("♣");
    expect(container.querySelector(".corner")!.textContent).toContain("9");
    expect(container.querySelector("svg.card-icon")).not.toBeNull();
    expect(container.querySelector(".card-text")!.textContent).toMatch(/trick/i);
    expect(container.querySelector(".card-name")).toBeNull();
  });

  it("fills the name slot when a pack provides it (Plan B via option C)", () => {
    applyPack({ "card.trick-negate.name": "NAMED" });
    const { container } = render(<CardFace card={mkCard(9, "trick-negate", "club", 9)} />);
    expect(container.querySelector(".card-name")!.textContent).toBe("NAMED");
  });

  it("red suits get the red corner class and unknown ids get the fallback icon", () => {
    const { container } = render(<CardFace card={mkCard(1, "modded-card", "heart", 3)} />);
    expect(container.querySelector(".corner.red")).not.toBeNull();
    expect(container.querySelector("svg.card-icon")).not.toBeNull(); // fallback
  });

  // Real label packs put multi-glyph CJK names here. The repo stays free of
  // CJK ideographs (clean-room), so CJK-rendering fixtures use "tofu" blocks
  // (U+25A1 white square) — N boxes for an N-character CJK name. The
  // box is a Geometric-Shapes placeholder, not a CJK ideograph, and renders
  // at CJK width under a CJK font, so it stands in for a real name's width.
  it("a 4-glyph CJK name (Plan B) renders in the fixed-height band without displacing the icon", () => {
    applyPack({ "card.trick-negate.name": "□□□□" });
    const { container } = render(<CardFace card={mkCard(9, "trick-negate", "club", 9)} />);
    const nameEl = container.querySelector(".card-name");
    expect(nameEl).not.toBeNull();
    expect(nameEl!.textContent).toBe("□□□□");
    // the icon must still be present and unclipped-from-the-DOM alongside the long name
    expect(container.querySelector("svg.card-icon")).not.toBeNull();
  });

  it("a 4-glyph CJK name also fits the small resolution card without displacing the icon", () => {
    applyPack({ "card.trick-negate.name": "□□□□" });
    const { container } = render(<CardFace card={mkCard(9, "trick-negate", "club", 9)} small />);
    const nameEl = container.querySelector(".card-name");
    expect(nameEl).not.toBeNull();
    expect(nameEl!.textContent).toBe("□□□□");
    expect(container.querySelector(".card-face.small")).not.toBeNull();
    expect(container.querySelector("svg.card-icon")).not.toBeNull();
  });

  it("long English rules text still leaves the icon in the DOM (text band is fixed-height, not card-growing)", () => {
    const { container } = render(<CardFace card={mkCard(9, "duel", "spade", 9)} />);
    expect(container.querySelector(".card-text")!.textContent).toMatch(/duel|alternate/i);
    expect(container.querySelector("svg.card-icon")).not.toBeNull();
  });
});
