import { describe, expect, it } from "vitest";
import { Game } from "@opencards/engine";
import { baseSet, makeHiddenRolesMode, CHARACTER, ROLE } from "../src/index.js";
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
    expect(leader.hp).toBe(base + 1); // the bonus point arrives filled, not as a wound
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

  it("a table without rebels is rejected at setup", () => {
    // the leader-death verdict pays the rebel team; a rebel-less house rule
    // would end such games with nobody winning
    const bad = { ...makeHiddenRolesMode({ 4: { leader: 1, guardian: 2, rebel: 0, traitor: 1 } }), id: "bad" };
    expect(() =>
      Game.create({
        content: [{ ...baseSet, modes: [] }, { id: "host", version: "0.0.0", modes: [bad] }],
        mode: "bad",
        players: Array.from({ length: 4 }, (_, i) => ({ id: `p${i + 1}`, character: roster[i]! })),
        seed: 1,
      }),
    ).toThrow("at least one rebel required");
  });

  it("role dealing is deterministic per seed and differs across seeds", () => {
    const dealt = (seed: number) =>
      realGame(5, seed).state.players.map((p) => p.role!.id);
    // exact pin: recreating the game from the same seed re-deals identically
    // (state.rng drives the deal; this fails if the deal stops consuming it)
    expect(dealt(1)).toEqual([
      ROLE.leader,
      ROLE.traitor,
      ROLE.guardian,
      ROLE.rebel,
      ROLE.rebel,
    ]);
    expect(dealt(1)).toEqual(dealt(1));
    // a diverging seed proves the role deck is actually shuffled: without
    // the shuffle every seed would deal the constructed guardian-first order
    expect(dealt(2)).not.toEqual(dealt(1));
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

  it("leader death: rebels win as a team", () => {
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

  it("a rebel who already died still wins when the leader falls", () => {
    // Regression pin: the rebels-win computation must not filter by
    // aliveness. p1 kills fellow rebel p2 first (both attack targets are
    // adjacent to p1 — base attack range is 1), then kills the leader on
    // p1's next turn; dead p2 must appear in the winners.
    const s = scenario(
      [
        { role: "rebel", hand: ["attack:heart:4", "attack:spade:3"] },
        { role: "rebel", hp: 1 },
        { role: "guardian" },
        { role: "leader", hp: 1 },
      ],
      { deathRules: "hidden-roles" },
    );
    // turn 1: p1 kills p2 (rebel-kill reward pays p1 three cards, incidental)
    s.play("p1", "attack", "p2");
    s.pass("p2");
    s.pass("p2"); s.pass("p3"); s.pass("p4"); s.pass("p1"); // rescue all-pass
    expect(s.g.state.players[1]!.alive).toBe(false);
    s.pass("p1"); // end p1's play phase
    // dead p2 is skipped; p3 and p4 pass their turns
    s.pass("p3");
    s.pass("p4");
    // p1's next turn: kill the leader
    s.play("p1", "attack", "p4");
    s.pass("p4");
    s.pass("p4"); s.pass("p1"); s.pass("p3"); // rescue: dying first, then seat order
    expect(s.g.finished).toBe(true);
    expect(s.g.state.players[1]!.alive).toBe(false);
    expect([...s.g.winners].sort()).toEqual(["p1", "p2"]);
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

  it("last rebel-side threat dead: leader team wins", () => {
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

  it("a guardian who already died still wins when the last threat falls", () => {
    // Regression pin mirroring the dead-rebel case: the leader-team-win
    // branch must not filter winners by aliveness either. The traitor kills
    // the guardian first; the leader then kills the traitor, and the DEAD
    // guardian must appear in the winners.
    const s = scenario(
      [
        { role: "leader", hand: ["attack:heart:4"] },
        { role: "traitor", hp: 1, hand: ["attack:spade:3"] },
        { role: "guardian", hp: 1 },
      ],
      { deathRules: "hidden-roles" },
    );
    s.pass("p1"); // turn 1: the leader holds fire
    // turn 2: the traitor kills the guardian
    s.play("p2", "attack", "p3");
    s.pass("p3");
    s.pass("p3"); s.pass("p1"); s.pass("p2"); // rescue: dying first, then seat order
    expect(s.g.state.players[2]!.alive).toBe(false);
    expect(s.g.finished).toBe(false); // the traitor still threatens: no verdict yet
    s.pass("p2"); // end the traitor's play phase
    // turn 3 (dead guardian skipped): the leader kills the traitor
    s.play("p1", "attack", "p2");
    s.pass("p2");
    s.pass("p2"); s.pass("p1"); // rescue: dead p3 is skipped
    expect(s.g.finished).toBe(true);
    expect(s.g.state.players[2]!.alive).toBe(false);
    expect([...s.g.winners].sort()).toEqual(["p1", "p3"]);
  });

  // A DEAD killer must never be rewarded: the killer's own DeathCleanupFrame
  // already discarded their zones, and no cleanup pass ever runs again, so a
  // reward drawn into their hand would strand permanently.
  //
  // This IS reachable with base-set content. The deflector's damage-redirect
  // may retarget a sweep portion's damage onto the CASTER (the receiver list
  // excludes only the deflector), killing the caster mid-sweep. The sweep
  // continues — each portion's continuation frame is pushed before its
  // damage frame — so later portions still deal damage sourced from the
  // now-dead caster. Here the last swept target is a rebel at 1 hp: their
  // death reaches hiddenRolesOnDeath with killer = the dead caster, and the
  // killer-aliveness guard must block the 3-card reward.
  it("a dead killer gets no reward: cards must not strand in a corpse hand", () => {
    const s = scenario(
      [
        { role: "guardian", hp: 1, hand: ["mass-attack-ranged"] },
        { character: CHARACTER.deflector, role: "traitor", hand: ["heal:heart:3"] },
        { role: "rebel", hp: 1 },
      ],
      { deathRules: "hidden-roles" },
    );
    s.play("p1", "mass-attack-ranged");
    // p2's portion: negate window all-passes; p2 declines the dodge demand
    s.pass("p1"); s.pass("p2"); s.pass("p3");
    s.pass("p2");
    // the deflector redirects the portion's damage onto the caster
    s.choose("p2", "yes");
    s.answer("p2", (o) => o.label === "card.heal");
    s.choose("p2", "p1");
    // p1 dies: rescue all-passes (dying first, then seat order)
    s.pass("p1"); s.pass("p2"); s.pass("p3");
    expect(s.g.state.players[0]!.alive).toBe(false);
    // p3's portion proceeds, sourced from the dead caster: negate window
    // (skips dead p1), dodge demand declined, rescue all-passes
    s.pass("p2"); s.pass("p3");
    s.pass("p3");
    s.pass("p3"); s.pass("p2");
    expect(s.g.state.players[2]!.alive).toBe(false);
    // the killing blow really came from the corpse
    const lastDmg = s.events().filter((e) => e.t === "damage-applied").at(-1)!;
    expect(lastDmg).toMatchObject({ source: "p1", target: "p3", amount: 1 });
    // the rebel-kill reward must NOT be paid into the dead killer's hand
    expect(s.hand("p1")).toHaveLength(0);
    expect(s.g.finished).toBe(false); // traitor p2 still alive: game goes on
  });
});
