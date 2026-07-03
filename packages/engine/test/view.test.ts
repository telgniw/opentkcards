import { describe, expect, it } from "vitest";
import { Game } from "../src/game.js";
import { fixtures } from "./fixtures.js";

function newGame() {
  return Game.create({
    content: [fixtures],
    mode: "fx-mode",
    players: ["p1", "p2", "p3"].map((id) => ({ id, character: "fx-vanilla" })),
    seed: 5,
  });
}

describe("viewFor", () => {
  it("shows your hand, others as counts only", () => {
    const g = newGame();
    const v = g.viewFor("p2");
    expect(v.you).toBe("p2");
    expect(v.yourHand.length).toBeGreaterThan(0);
    const p1Seat = v.seats.find((s) => s.player === "p1")!;
    expect(p1Seat.handCount).toBeGreaterThan(0);
    expect((p1Seat as { hand?: unknown }).hand).toBeUndefined();
  });

  it("hides unrevealed roles of others, shows own and revealed roles", () => {
    const g = newGame();
    const v = g.viewFor("p2");
    expect(v.seats.find((s) => s.player === "p2")!.role).toBe("fx-agent");
    expect(v.seats.find((s) => s.player === "p1")!.role).toBe("fx-lord"); // revealed
    expect(v.seats.find((s) => s.player === "p3")!.role).toBeNull(); // hidden
  });

  it("leaks nothing: serialized view contains no other hand or hidden role", () => {
    const g = newGame();
    const json = JSON.stringify(g.viewFor("p2"));
    for (const other of ["p1", "p3"]) {
      const hand = g.state.players.find((p) => p.id === other)!.hand;
      // trailing comma avoids substring false positives (id 7 vs id 71):
      // instanceId is the first key JSON.stringify emits for a card
      for (const card of hand)
        expect(json).not.toContain(`"instanceId":${card.instanceId},`);
    }
    // p3's hidden role id appears nowhere except p2's own equal-valued role:
    // count occurrences instead of asserting absence
    const occurrences = json.split('"fx-agent"').length - 1;
    expect(occurrences).toBe(1); // only p2's own role
  });

  it("view is a snapshot: mutating it does not affect the game", () => {
    const g = newGame();
    const v = g.viewFor("p1");
    v.yourHand.pop();
    expect(g.viewFor("p1").yourHand.length).toBe(v.yourHand.length + 1);
  });

  it("pending question is visible in full only to its addressee", () => {
    const g = newGame(); // p1's play-phase question is pending
    const mine = g.viewFor("p1").pending;
    expect(mine?.to).toBe("p1");
    expect(mine?.question?.options.length).toBeGreaterThan(0);
    const theirs = g.viewFor("p2").pending;
    expect(theirs?.to).toBe("p1"); // whose turn it is: public
    expect(theirs?.question).toBeNull(); // the options: private
  });
});
