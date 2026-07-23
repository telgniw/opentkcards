import { describe, expect, it } from "vitest";
import { rotateClockwise } from "../src/rotate.js";

describe("rotateClockwise", () => {
  it("rotates so the anchor leads the result", () => {
    expect(rotateClockwise(["p1", "p2", "p3", "p4"], "p3")).toEqual([
      "p3", "p4", "p1", "p2",
    ]);
  });

  it("anchor at the front stays in place", () => {
    expect(rotateClockwise(["p1", "p2", "p3"], "p1")).toEqual([
      "p1", "p2", "p3",
    ]);
  });

  it("anchor at the end wraps around", () => {
    expect(rotateClockwise(["p1", "p2", "p3"], "p3")).toEqual([
      "p3", "p1", "p2",
    ]);
  });

  it("dropAnchor omits the anchor from the result", () => {
    expect(rotateClockwise(["p1", "p2", "p3", "p4"], "p2", true)).toEqual([
      "p3", "p4", "p1",
    ]);
  });

  it("dropAnchor with single-element array returns empty", () => {
    expect(rotateClockwise(["p1"], "p1", true)).toEqual([]);
  });

  it("anchor not present returns a copy without the anchor string when dropAnchor", () => {
    expect(rotateClockwise(["p1", "p2", "p3"], "p99", true)).toEqual([
      "p1", "p2", "p3",
    ]);
  });

  it("anchor not present returns a full copy when not dropAnchor", () => {
    expect(rotateClockwise(["p1", "p2", "p3"], "p99")).toEqual([
      "p1", "p2", "p3",
    ]);
  });

  it("empty array returns empty", () => {
    expect(rotateClockwise([], "p1")).toEqual([]);
    expect(rotateClockwise([], "p1", true)).toEqual([]);
  });
});
