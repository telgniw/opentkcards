import { describe, expect, it } from "vitest";
import { Game } from "../src/game.js";
import { buildView } from "../src/view.js";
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
    expect(v.seats.map((s) => s.seat)).toEqual([0, 1, 2]);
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

  it("turn carries exactly active and phase", () => {
    const g = newGame();
    const v = g.viewFor("p1");
    expect(Object.keys(v.turn!).sort()).toEqual(["active", "phase"]);
  });

  it("carries the character's faction (public data) into every seat", () => {
    const g = newGame(); // every seat is fx-vanilla
    const def = fixtures.characters!.find((c) => c.id === "fx-vanilla")!;
    const v = g.viewFor("p1");
    expect(v.seats.length).toBeGreaterThan(0);
    for (const seat of v.seats) expect(seat.character.faction).toBe(def.faction);
  });

  it("deep snapshot: pending options and public zones are copies", () => {
    const g = newGame();
    const v = g.viewFor("p1");
    const optCount = g.pending!.options.length;
    v.pending!.question!.options.pop(); // forgery attempt via the view
    expect(g.pending!.options.length).toBe(optCount); // engine unaffected
    const v2 = g.viewFor("p2");
    v2.discardPile.push({ instanceId: 999, defId: "fx-blank", suit: "spade", rank: 1 });
    v2.seats[0]!.equipment.push({ instanceId: 998, defId: "fx-blank", suit: "spade", rank: 1 });
    expect(g.state.discard).toHaveLength(0);
    expect(g.state.players[0]!.equipment).toHaveLength(0);
  });

  it("reveals every role once the game is finished (E7)", () => {
    const g = newGame();
    const v = buildView({ ...g.state, finished: true }, "p2", null);
    expect(v.seats.map((s) => [s.player, s.role])).toEqual([
      ["p1", "fx-lord"],
      ["p2", "fx-agent"],
      ["p3", "fx-agent"],
    ]);
    // and the unfinished counterpart still hides p3
    const live = buildView(g.state, "p2", null);
    expect(live.seats.find((s) => s.player === "p3")!.role).toBeNull();
  });
});
