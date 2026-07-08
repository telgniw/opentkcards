import { shuffle, type DeathContext, type ModeDef, type PlayerId } from "@opencards/engine";
import { MODE, ROLE } from "./ids.js";

export interface RoleRow {
  leader: number;
  guardian: number;
  rebel: number;
  traitor: number;
}
export type RoleTable = Record<number, RoleRow>;

export const DEFAULT_ROLE_TABLE: RoleTable = {
  4: { leader: 1, guardian: 1, rebel: 1, traitor: 1 },
  5: { leader: 1, guardian: 1, rebel: 2, traitor: 1 },
  6: { leader: 1, guardian: 1, rebel: 3, traitor: 1 },
  7: { leader: 1, guardian: 2, rebel: 3, traitor: 1 },
  8: { leader: 1, guardian: 2, rebel: 4, traitor: 1 },
};

// The role table is a construction argument so hosts can house-rule counts
// (more traitors for veteran tables) without touching engine or content.
export function makeHiddenRolesMode(table: RoleTable = DEFAULT_ROLE_TABLE): ModeDef {
  return {
    id: MODE.hiddenRoles,
    seats: { min: 4, max: 8 },
    setup: (state) => {
      const row = table[state.players.length];
      if (!row) throw new Error(`no role row for ${state.players.length} players`);
      if (row.leader !== 1) throw new Error("exactly one leader required");
      // the leader-death verdict pays the rebel team: a rebel-less table
      // would end such games with empty winners, so reject it up front
      if (row.rebel < 1) throw new Error("at least one rebel required");
      const deck: string[] = [
        ...Array.from({ length: row.guardian }, () => ROLE.guardian),
        ...Array.from({ length: row.rebel }, () => ROLE.rebel),
        ...Array.from({ length: row.traitor }, () => ROLE.traitor),
      ];
      if (deck.length !== state.players.length - 1)
        throw new Error("role table row does not match player count");
      shuffle(state.rng, deck);
      // the engine starts turns at seat 0: the leader takes seat 0, which is
      // equivalent to random leader seating up to relabeling
      const leader = state.players[0]!;
      leader.role = { id: ROLE.leader, revealed: true };
      leader.maxHp += 1;
      leader.hp += 1;
      for (let i = 1; i < state.players.length; i++)
        state.players[i]!.role = { id: deck[i - 1]!, revealed: false };
    },
    phases: [
      { id: "draw", run: (ctx, p) => ctx.draw(p, 2) },
      { id: "play", run: (ctx, p) => ctx.playLoop(p) },
      { id: "discard", run: (ctx, p) => ctx.enforceHandLimit(p, ctx.hpOf(p)) },
    ],
    onDeath: hiddenRolesOnDeath,
  };
}

// Exported for the scenario builder: rigged states reuse the real death rules.
export function hiddenRolesOnDeath(
  ctx: DeathContext,
  dead: PlayerId,
): { winners: PlayerId[] } | null {
  const roleOf = (id: PlayerId) =>
    ctx.state.players.find((p) => p.id === id)!.role!.id;
  const deadRole = roleOf(dead);

  // rewards and penalties run before the verdict; if the verdict ends the
  // game they are moot but harmless (the classic order pays first too).
  // The killer must be ALIVE: a dead killer's hand is post-cleanup, so
  // drawing to it would strand cards permanently (engine contract).
  const killer = ctx.state.players.find((p) => p.id === ctx.killer);
  if (killer && killer.alive && killer.id !== dead) {
    if (deadRole === ROLE.rebel) ctx.draw(killer.id, 3);
    if (deadRole === ROLE.guardian && roleOf(killer.id) === ROLE.leader) {
      const hand = ctx.handOf(killer.id).map((c) => c.instanceId);
      if (hand.length > 0)
        ctx.moveCards(hand, { zone: "hand", owner: killer.id }, { zone: "discard" }, "guardian-penalty");
    }
  }

  if (deadRole === ROLE.leader) {
    const alive = ctx.state.players.filter((p) => p.alive);
    if (alive.length === 1 && roleOf(alive[0]!.id) === ROLE.traitor)
      return { winners: [alive[0]!.id] };
    return {
      winners: ctx.state.players.filter((p) => p.role!.id === ROLE.rebel).map((p) => p.id),
    };
  }
  const threatsAlive = ctx.state.players.some(
    (p) => p.alive && (p.role!.id === ROLE.rebel || p.role!.id === ROLE.traitor),
  );
  if (!threatsAlive)
    return {
      winners: ctx.state.players
        .filter((p) => p.role!.id === ROLE.leader || p.role!.id === ROLE.guardian)
        .map((p) => p.id),
    };
  return null;
}
