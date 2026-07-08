import {
  ENGINE_VERSION,
  Game,
  type Agent,
  type Command,
  type GameConfig,
  type GameEvent,
  type SubmitResult,
} from "@opencards/engine";
import { RandomAgent } from "./random-agent.js";

export interface ReplayArtifact {
  engineVersion: string;
  config: GameConfig;
  commands: Command[];
}

export interface RunResult {
  events: GameEvent[];
  artifact: ReplayArtifact;
  winners: readonly string[];
  turns: number;
  // final roles by player id, read host-side from authoritative state (the
  // agent boundary is unaffected: agents still see only PlayerView)
  roles: Record<string, string>;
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

// A rejection here means an engine or agent bug (agents pick from the
// engine's own cloned options); the artifact makes it reproducible.
export class IllegalCommandError extends Error {
  constructor(
    readonly artifact: ReplayArtifact,
    readonly cmd: Command,
    code: string,
  ) {
    super(`agent produced illegal command (${code}): ` + JSON.stringify(cmd));
    this.name = "IllegalCommandError";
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

  // count create-time turns once, then increment from each submit's slice
  let turns = game.eventLog.filter((e) => e.t === "turn-started").length;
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
    // Any error escaping submit (engine invariant or ContentError) gains the
    // replay artifact plus the crashing command, so the failure record is
    // self-sufficient: the artifact replays TO the crash; cmd steps THROUGH it.
    let r: SubmitResult;
    try {
      r = game.submit(cmd);
    } catch (e) {
      if (e && typeof e === "object" && !("artifact" in e)) {
        (e as { artifact?: unknown }).artifact = artifact();
        (e as { cmd?: unknown }).cmd = cmd;
      }
      throw e;
    }
    if (!r.ok) throw new IllegalCommandError(artifact(), cmd, r.error.code);
    commands.push(cmd);
    for (const e of r.events) if (e.t === "turn-started") turns++;
    if (turns > opts.turnCap) throw new StuckGameError(artifact(), opts.turnCap);
  }
  if (!game.finished)
    throw new Error("invariant: stack exhausted but game not finished");
  return {
    events: [...game.eventLog],
    artifact: artifact(),
    winners: game.winners,
    turns,
    roles: Object.fromEntries(
      game.state.players.map((p) => [p.id, p.role?.id ?? "none"]),
    ),
  };
}
