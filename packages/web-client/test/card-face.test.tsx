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
});
