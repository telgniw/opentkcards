import {
  ENGINE_VERSION,
  Game,
  type Agent,
  type Command,
  type GameConfig,
  type GameEvent,
} from "@opencards/engine";
import { RandomAgent } from "./random-agent.js";

export interface ReplayArtifact {
  engineVersion: string;
  config: GameConfig;
  commands: Command[];
}

export interface RunResult {
  finished: boolean;
  events: GameEvent[];
  artifact: ReplayArtifact;
  winners: readonly string[];
}

export class StuckGameError extends Error {
  constructor(readonly artifact: ReplayArtifact, turnCap: number) {
    super(
      `game exceeded ${turnCap} turns; replay artifact:\n` +
        JSON.stringify({ ...artifact, config: { ...artifact.config, content: "<by reference>" } }),
    );
    this.name = "StuckGameError";
  }
}

export async function runGame(
  config: GameConfig,
  opts: { agentSeed: number; turnCap: number },
): Promise<RunResult> {
  const game = Game.create(config);
  const agents = new Map<string, Agent>(
    config.players.map((p, i) => [
      p.id,
      new RandomAgent(opts.agentSeed * 1000 + i),
    ]),
  );
  const commands: Command[] = [];
  const artifact = (): ReplayArtifact => ({
    engineVersion: ENGINE_VERSION,
    config,
    commands,
  });

  let turns = 0;
  while (!game.finished && game.pending) {
    const q = game.pending;
    // Agent boundary contract: agents receive ONLY the filtered PlayerView
    // and its cloned question — never raw state, eventLog, or SubmitResult.
    const view = game.viewFor(q.to);
    const a = await agents.get(q.to)!.decide(view, view.pending!.question!);
    const cmd: Command = {
      player: q.to,
      questionId: a.questionId,
      optionId: a.optionId,
    };
    const r = game.submit(cmd);
    if (!r.ok)
      throw new Error(
        `agent produced illegal command (${r.error.code}); engine bug or agent bug: ` +
          JSON.stringify(cmd),
      );
    commands.push(cmd);
    turns = game.eventLog.reduce(
      (n, e) => (e.t === "turn-started" ? n + 1 : n),
      0,
    );
    if (turns > opts.turnCap) throw new StuckGameError(artifact(), opts.turnCap);
  }
  return {
    finished: game.finished,
    events: [...game.eventLog],
    artifact: artifact(),
    winners: game.winners,
  };
}
