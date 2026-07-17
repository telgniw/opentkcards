import {
  Game,
  type CardDef,
  type CardInstance,
  type CharacterDef,
  type ContentModule,
  type GameEvent,
  type PlayerId,
  type Question,
  type Suit,
} from "@opencards/engine";
import { expect } from "vitest";
import { baseSet } from "../src/index.js";
import { hiddenRolesOnDeath } from "../src/mode.js";

export interface SeatSpec {
  character?: string; // defaults to the skill-less sc-blank
  role?: string;
  hp?: number;
  hand?: string[]; // "defId" or "defId:suit:rank" for suit-sensitive rigs
  equipment?: string[];
}

interface CardSpec { defId: string; suit?: Suit; rank?: number }

function parse(spec: string): CardSpec {
  // empty segments coerce to undefined so "attack::3" means any-suit rank 3
  const [defId, suit, rank] = spec.split(":");
  return {
    defId: defId!,
    suit: suit ? (suit as Suit) : undefined,
    rank: rank ? Number(rank) : undefined,
  };
}

export class Scenario {
  readonly g: Game;
  readonly ids: PlayerId[];

  constructor(
    seats: SeatSpec[],
    opts?: {
      seed?: number;
      phases?: "play-only" | "full";
      extraCards?: CardDef[];
      // test-only character defs (e.g. one combining two skills that no
      // single base-set character carries together, to pin an interaction)
      extraCharacters?: CharacterDef[];
      // "hidden-roles" delegates the scenario mode's onDeath to the real
      // hiddenRolesOnDeath, so rigged states exercise the actual base-set
      // reward/penalty/verdict logic instead of last-man-standing. Every
      // seat's role must be rigged (SeatSpec.role) when this is set —
      // hiddenRolesOnDeath looks up `p.role!.id` for every player and
      // throws on a missing role.
      deathRules?: "hidden-roles";
    },
  ) {
    this.ids = seats.map((_, i) => `p${i + 1}`);
    const scenarioModule: ContentModule = {
      id: "scenario",
      version: "0.0.0",
      // test-only card defs injected for this scenario only; their copies
      // join the shuffled draw pile alongside base-set's cards
      cards: opts?.extraCards ?? [],
      // the skill-less default character every unspecified seat uses, plus
      // any test-only characters this scenario needs
      characters: [
        { id: "sc-blank", maxHp: 4, skills: [], faction: "sc-faction" },
        ...(opts?.extraCharacters ?? []),
      ],
      modes: [
        {
          id: "sc-mode",
          seats: { min: 2, max: 8 },
          setup: (state) => {
            for (let i = 0; i < seats.length; i++) {
              const p = state.players[i]!;
              const s = seats[i]!;
              if (s.role) p.role = { id: s.role, revealed: s.role === "leader" };
              const take = (spec: string) => {
                const want = parse(spec);
                const idx = state.draw.findIndex(
                  (c) =>
                    c.defId === want.defId &&
                    (want.suit === undefined || c.suit === want.suit) &&
                    (want.rank === undefined || c.rank === want.rank),
                );
                if (idx < 0) throw new Error(`scenario: no ${spec} left in draw pile`);
                return state.draw.splice(idx, 1)[0]!;
              };
              for (const spec of s.hand ?? []) p.hand.push(take(spec));
              for (const spec of s.equipment ?? []) p.equipment.push(take(spec));
              if (s.hp !== undefined) p.hp = s.hp;
            }
          },
          phases:
            opts?.phases === "full"
              ? [
                  { id: "draw", run: (ctx, p) => ctx.draw(p, 2) },
                  { id: "play", run: (ctx, p) => ctx.playLoop(p) },
                  { id: "discard", run: (ctx, p) => ctx.enforceHandLimit(p, ctx.hpOf(p)) },
                ]
              : [{ id: "play", run: (ctx, p) => ctx.playLoop(p) }],
          onDeath:
            opts?.deathRules === "hidden-roles"
              ? hiddenRolesOnDeath
              : (ctx) => {
                  const alive = ctx.state.players.filter((p) => p.alive);
                  return alive.length === 1 ? { winners: [alive[0]!.id] } : null;
                },
        },
      ],
    };
    this.g = Game.create({
      content: [baseSet, scenarioModule],
      mode: "sc-mode",
      players: seats.map((s, i) => ({
        id: this.ids[i]!,
        character: s.character ?? "sc-blank",
      })),
      seed: opts?.seed ?? 1,
      startingHandSize: 0,
    });
  }

  q(): Question {
    const q = this.g.pending;
    if (!q) throw new Error("no pending question");
    return q;
  }

  private submit(player: PlayerId, optionId: string): void {
    const r = this.g.submit({ player, questionId: this.q().id, optionId });
    expect(r.ok, `submit ${optionId} for ${player}: ${JSON.stringify(r)}`).toBe(true);
  }

  // pick an option by predicate; fails loudly with the option list so
  // scenario scripts stay debuggable
  answer(player: PlayerId, pred: (o: Question["options"][number]) => boolean): void {
    const q = this.q();
    expect(q.to).toBe(player);
    const opt = q.options.find(pred);
    if (!opt)
      throw new Error(
        `no matching option for ${player}; had ${JSON.stringify(
          q.options.map((o) => ({ id: o.id, label: o.label })),
        )}`,
      );
    this.submit(player, opt.id);
  }

  play(player: PlayerId, defId: string, target?: PlayerId): void {
    this.answer(
      player,
      (o) =>
        o.action.type === "play-card" &&
        o.label === `card.${defId}` &&
        (target === undefined || (o.action.targets.length === 1 && o.action.targets[0] === target)),
    );
  }

  // play by exact defId:suit:rank in the player's hand, matching the option
  // whose action.card is that instance — for scripts that must pick a
  // specific instance among same-defId cards (e.g. red vs. black attacks)
  playCard(player: PlayerId, spec: string, target?: PlayerId): void {
    const want = parse(spec);
    const inst = this.g.state.players
      .find((p) => p.id === player)!
      .hand.find(
        (c) =>
          c.defId === want.defId &&
          (want.suit === undefined || c.suit === want.suit) &&
          (want.rank === undefined || c.rank === want.rank),
      );
    if (!inst) throw new Error(`playCard: ${spec} not in ${player}'s hand`);
    this.answer(
      player,
      (o) =>
        o.action.type === "play-card" &&
        o.action.card === inst.instanceId &&
        (target === undefined || (o.action.targets.length === 1 && o.action.targets[0] === target)),
    );
  }

  respond(player: PlayerId, defId: string): void {
    this.answer(player, (o) => o.action.type === "respond-card" && o.label === `card.${defId}`);
  }

  pass(player: PlayerId): void {
    this.answer(player, (o) => o.id === "pass");
  }

  choose(player: PlayerId, optionId: string): void {
    this.answer(player, (o) => o.id === optionId);
  }

  hp(player: PlayerId): number {
    return this.g.state.players.find((p) => p.id === player)!.hp;
  }

  hand(player: PlayerId): string[] {
    return this.g.state.players.find((p) => p.id === player)!.hand.map((c) => c.defId);
  }

  events(): GameEvent[] {
    return this.g.eventLog;
  }
}

export function scenario(seats: SeatSpec[], opts?: ConstructorParameters<typeof Scenario>[1]): Scenario {
  return new Scenario(seats, opts);
}

// Direct state surgery on the seeded draw pile: reorders an existing draw
// card matching `pred` to the top (both JudgmentFrame's reveal and draw()
// consume from the END of state.draw) rather than fabricating a new one,
// mirroring the established engine-test pattern (e.g. engine/test/
// judgment.test.ts pushes a specific card to the top of state.draw before
// pumping a JudgmentFrame). Unlike those bare-engine tests, a Scenario's Game
// is built via Game.create, which DOES enforce card-conservation invariants
// — so reordering an existing card, never inventing one, is load-bearing:
// fabricating a card would trip the "extra card" invariant on the next emit.
// CAVEAT — no intervening draws: this rigs raw state once, ahead of time;
// it does not track further draws. Any draw that consumes from the pile
// BEFORE the draw or judgment under test (an intervening draw phase, a
// draw-two trick, an earlier judgment) takes the rigged card first and
// invalidates the rig. Callers must rig immediately before the specific
// draw/judgment they are targeting.
export function rigDraw(s: Scenario, pred: (c: CardInstance) => boolean): void {
  const idx = s.g.state.draw.findIndex(pred);
  if (idx < 0) throw new Error("rigDraw: no matching card left in the draw pile");
  const [card] = s.g.state.draw.splice(idx, 1);
  s.g.state.draw.push(card!);
}
