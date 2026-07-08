import { describe, expect, it } from "vitest";
import { Game, type DeathContext } from "@opencards/engine";
import { baseSet, makeHiddenRolesMode, CHARACTER, ROLE } from "../src/index.js";
import { hiddenRolesOnDeath } from "../src/mode.js";
import { scenario } from "./scenario.js";

const roster = Object.values(CHARACTER);

function realGame(count: number, seed = 1) {
  return Game.create({
    content: [baseSet],
    mode: "hidden-roles",
    players: Array.from({ length: count }, (_, i) => ({
      id: `p${i + 1}`,
      character: roster[i]!,
    })),
    seed,
  });
}

describe("role dealing", () => {
  it.each([
    [4, 1, 1, 1],
    [5, 1, 2, 1],
    [6, 1, 3, 1],
    [7, 2, 3, 1],
    [8, 2, 4, 1],
  ])("%i players deal the default table", (count, guardians, rebels, traitors) => {
    const g = realGame(count);
    const roles = g.state.players.map((p) => p.role!.id);
    expect(roles.filter((r) => r === ROLE.leader)).toHaveLength(1);
    expect(roles.filter((r) => r === ROLE.guardian)).toHaveLength(guardians);
    expect(roles.filter((r) => r === ROLE.rebel)).toHaveLength(rebels);
    expect(roles.filter((r) => r === ROLE.traitor)).toHaveLength(traitors);
  });

  it("leader sits at seat 0 with +1 max hp and takes the first turn", () => {
    const g = realGame(5);
    const leader = g.state.players[0]!;
    expect(leader.role).toMatchObject({ id: ROLE.leader, revealed: true });
    const base = baseSet.characters!.find((c) => c.id === leader.character.id)!.maxHp;
    expect(leader.maxHp).toBe(base + 1);
    const firstTurn = g.eventLog.find((e) => e.t === "turn-started")!;
    expect(firstTurn).toMatchObject({ player: leader.id });
  });

  it("only the leader's role is visible to others; own role always visible", () => {
    const g = realGame(4);
    const view = g.viewFor("p3");
    expect(view.seats[0]!.role).toBe(ROLE.leader);
    for (const seat of view.seats) {
      if (seat.player === "p3") expect(seat.role).not.toBeNull();
      else if (seat.player !== "p1") expect(seat.role).toBeNull();
    }
  });

  it("a host-supplied table overrides the default", () => {
    const custom = { ...makeHiddenRolesMode({ 4: { leader: 1, guardian: 0, rebel: 2, traitor: 1 } }), id: "custom" };
    const g = Game.create({
      content: [{ ...baseSet, modes: [] }, { id: "host", version: "0.0.0", modes: [custom] }],
      mode: "custom",
      players: Array.from({ length: 4 }, (_, i) => ({ id: `p${i + 1}`, character: roster[i]! })),
      seed: 2,
    });
    const roles = g.state.players.map((p) => p.role!.id);
    expect(roles.filter((r) => r === ROLE.rebel)).toHaveLength(2);
    expect(roles.filter((r) => r === ROLE.guardian)).toHaveLength(0);
  });
});

describe("death rules and verdicts", () => {
  // scenario harness with deathRules: "hidden-roles" — the scenario mode's
  // onDeath delegates to the real hiddenRolesOnDeath so rigged states reuse
  // the actual reward/penalty/verdict logic.
  it("killing a rebel rewards the killer with 3 cards", () => {
    const s = scenario(
      [
        { role: "leader", hand: ["attack:heart:4"] },
        { role: "rebel", hp: 1 },
        { role: "traitor" },
      ],
      { deathRules: "hidden-roles" },
    );
    s.play("p1", "attack", "p2");
    s.pass("p2");
    s.pass("p2"); s.pass("p3"); s.pass("p1"); // rescue: dying first, then seat order
    expect(s.g.state.players[1]!.alive).toBe(false);
    expect(s.hand("p1")).toHaveLength(3);
  });

  it("a leader who kills their own guardian discards their whole hand", () => {
    const s = scenario(
      [
        { role: "leader", hand: ["attack:heart:4", "dodge", "heal"] },
        { role: "guardian", hp: 1 },
        { role: "rebel" },
      ],
      { deathRules: "hidden-roles" },
    );
    s.play("p1", "attack", "p2");
    s.pass("p2");
    s.pass("p2"); s.pass("p3"); s.pass("p1");
    expect(s.hand("p1")).toHaveLength(0);
  });

  it("leader death: rebels win as a team, dead rebels included", () => {
    const s = scenario(
      [
        { role: "rebel", hand: ["attack:heart:4"] },
        { role: "leader", hp: 1 },
        { role: "rebel" },
        { role: "guardian" },
      ],
      { deathRules: "hidden-roles" },
    );
    s.play("p1", "attack", "p2");
    s.pass("p2");
    s.pass("p2"); s.pass("p3"); s.pass("p4"); s.pass("p1");
    expect(s.g.finished).toBe(true);
    expect([...s.g.winners].sort()).toEqual(["p1", "p3"]);
  });

  it("leader death with only the traitor left standing: traitor wins alone", () => {
    const s = scenario(
      [
        { role: "traitor", hand: ["attack:heart:4"] },
        { role: "leader", hp: 1 },
      ],
      { deathRules: "hidden-roles" },
    );
    s.play("p1", "attack", "p2");
    s.pass("p2");
    s.pass("p2"); s.pass("p1");
    expect([...s.g.winners]).toEqual(["p1"]);
  });

  it("last rebel-side threat dead: leader team wins including dead guardians", () => {
    const s = scenario(
      [
        { role: "leader", hand: ["attack:heart:4"] },
        { role: "traitor", hp: 1 },
        { role: "guardian" },
      ],
      { deathRules: "hidden-roles" },
    );
    s.play("p1", "attack", "p2");
    s.pass("p2");
    s.pass("p2"); s.pass("p3"); s.pass("p1");
    expect(s.g.finished).toBe(true);
    expect([...s.g.winners].sort()).toEqual(["p1", "p3"]);
  });

  // A DEAD killer must never be rewarded: cards drawn into a corpse's hand
  // strand there permanently (DeathCleanupFrame has already run for THAT
  // corpse by the time it happens; a killer who dies mid-resolution would
  // never get a cleanup pass of its own).
  //
  // This is not reachable end-to-end through Game.create + scenario() today:
  // base-set has no on-death/deathrattle skill and no card resolve that
  // issues a second dealDamage within one card's resolution (grep confirms
  // the only ctx.dealDamage call sites are the attack and duel resolves, one
  // call each), so nothing in current content can kill the attacker before
  // the original target's own death finishes resolving. Rather than script
  // an unreachable scenario, this asserts the guard directly against
  // hiddenRolesOnDeath with a hand-built DeathContext whose killer is
  // already dead.
  it("hiddenRolesOnDeath pays no reward when the killer is already dead", () => {
    let drawCalls = 0;
    let moveCalls = 0;
    const state = {
      players: [
        { id: "p1", role: { id: ROLE.traitor, revealed: false }, alive: false },
        { id: "p2", role: { id: ROLE.rebel, revealed: false }, alive: true },
      ],
    };
    const ctx = {
      state,
      killer: "p1",
      draw: () => {
        drawCalls++;
      },
      handOf: () => [],
      moveCards: () => {
        moveCalls++;
      },
    } as unknown as DeathContext;

    hiddenRolesOnDeath(ctx, "p2");

    expect(drawCalls).toBe(0);
    expect(moveCalls).toBe(0);
  });
});
