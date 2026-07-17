import { describe, expect, it } from "vitest";
import {
  Game,
  makeArtifact,
  type Command,
  type ContentModule,
  type GameConfig,
  type PlayerId,
  type Question,
} from "@opencards/engine";
import { baseSet, CARD, CHARACTER, ROLE } from "@opencards/base-set";
import { runGame } from "../src/run-game.js";
import { auditArtifact, formatReport } from "../src/audit.js";

describe("auditArtifact", () => {
  it("replays an artifact and accounts for every card", async () => {
    // if this seed ever produces a StuckGameError, bump it to the next
    // integer that finishes and keep that — determinism matters, not the value
    const result = await runGame(
      {
        content: [baseSet],
        mode: "hidden-roles",
        players: [
          { id: "seat-0", character: CHARACTER.warlord },
          { id: "seat-1", character: CHARACTER.deflector },
          { id: "seat-2", character: CHARACTER.berserker },
          { id: "seat-3", character: CHARACTER.reaver },
        ],
        seed: 1,
      },
      { agentSeed: 7, turnCap: 400 },
    );
    const report = auditArtifact(result.artifact, [baseSet]);
    expect(report.finished).toBe(true);
    expect(report.winners.length).toBeGreaterThan(0);
    expect(report.commands).toBe(result.artifact.commands.length);
    expect(report.conservation.ok).toBe(true);
    expect(report.conservation.counted).toBe(report.conservation.expected);
    expect(report.plays.length).toBeGreaterThan(0);
    // every play either exited the resolution zone or is an end-of-game
    // leftover (a game-ending card stays there by design — backlog E6)
    expect(report.stranded).toEqual([]);
    for (const p of report.plays) expect(p.exit !== null || p.atGameEnd).toBe(true);
    // the formatter is pure and covers the headline numbers
    const text = formatReport(report).join("\n");
    expect(text).toContain(`conservation ${report.conservation.counted}/${report.conservation.expected}`);
    expect(text).toContain("finished=true");

    // a truncated artifact (the StuckGameError shape) is an unfinished but
    // defect-free game: replaying a prefix of a valid game's commands is
    // always a valid partial game, so it must audit clean (exit-0 semantics)
    const truncated = {
      ...result.artifact,
      commands: result.artifact.commands.slice(0, Math.floor(result.artifact.commands.length / 2)),
    };
    const partial = auditArtifact(truncated, [baseSet]);
    expect(partial.finished).toBe(false);
    expect(partial.stranded).toEqual([]);
    expect(partial.conservation.ok).toBe(true);
  });

  // T8 rider: the responses tally used to key only on reason === "response",
  // so a lord-guard volunteer's dodge (reason "guard-response" — see
  // base-set/src/skills.ts's SKILL.lordGuard) never showed up here even
  // though it is exactly the same kind of response-window contribution. This
  // rigs a minimal, test-only mode (same technique as base-set's
  // test/scenario.ts, just inlined — that harness lives in base-set's test
  // dir and isn't importable from here) to force the guard path
  // deterministically, then asserts the volunteer's card is counted.
  it("counts a lord-guard volunteer's dodge (guard-response) in the responses tally", () => {
    const riderMode: ContentModule = {
      id: "audit-rider",
      version: "0.0.0",
      cards: [],
      characters: [{ id: "audit-rider-blank", maxHp: 4, skills: [], faction: "neutral" }],
      modes: [
        {
          id: "audit-rider-mode",
          seats: { min: 2, max: 8 },
          setup: (state) => {
            const take = (defId: string) => {
              const idx = state.draw.findIndex((c) => c.defId === defId);
              if (idx < 0) throw new Error(`rider fixture: no ${defId} left in draw pile`);
              return state.draw.splice(idx, 1)[0]!;
            };
            state.players[0]!.hand.push(take(CARD.attack)); // p1: attacker
            state.players[1]!.role = { id: ROLE.leader, revealed: true }; // p2: usurper, leader
            state.players[2]!.hand.push(take(CARD.dodge)); // p3: schemer (north), the volunteer
          },
          phases: [{ id: "play", run: (ctx, p) => ctx.playLoop(p) }],
          onDeath: () => null, // unreachable: the attack is fully dodged, nobody dies
        },
      ],
    };
    const config: GameConfig = {
      content: [baseSet, riderMode],
      mode: "audit-rider-mode",
      players: [
        { id: "p1", character: "audit-rider-blank" },
        { id: "p2", character: CHARACTER.usurper },
        { id: "p3", character: CHARACTER.schemer },
      ],
      seed: 1,
      startingHandSize: 0,
    };
    const g = Game.create(config);
    const commands: Command[] = [];
    const answer = (player: PlayerId, pred: (o: Question["options"][number]) => boolean): void => {
      const q = g.pending;
      if (!q) throw new Error("no pending question");
      expect(q.to).toBe(player);
      const opt = q.options.find(pred);
      if (!opt)
        throw new Error(`no matching option for ${player}; had ${JSON.stringify(q.options)}`);
      const cmd: Command = { player, questionId: q.id, optionId: opt.id };
      const r = g.submit(cmd);
      expect(r.ok, JSON.stringify(r)).toBe(true);
      commands.push(cmd);
    };

    // p1 attacks p2 (the leader-usurper)
    answer("p1", (o) => o.action.type === "play-card" && o.label === `card.${CARD.attack}`);
    // lord-guard's skill-offer to p2: accept the guard call
    answer("p2", (o) => o.id === "yes");
    // guard sub-poll asks p3 (north, clockwise from the lord); she volunteers her dodge
    answer("p3", (o) => o.action.type === "respond-card" && o.label === `card.${CARD.dodge}`);

    const artifact = makeArtifact(config, commands);
    const report = auditArtifact(artifact, [baseSet, riderMode]);
    expect(report.responses).toHaveLength(1);
    expect(report.responses[0]).toMatchObject({ by: "p3", defIds: [CARD.dodge] });
  });
});
