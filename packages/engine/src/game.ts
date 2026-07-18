import { Frame, PUMP_ITERATION_CAP, STACK_DEPTH_CAP } from "./frames.js";
import type { GameEvent, PlayerId } from "./events.js";
import type { Command, Question } from "./questions.js";
import type { CommandError } from "./errors.js";
import { buildRegistry, type ContentModule, type Registry } from "./content.js";
import { applyEvent, checkInvariants, initialState, type GameState } from "./state.js";
import { seedRng, shuffle } from "./rng.js";
import { TurnDirector } from "./turn.js";
import { drawCards } from "./ctx.js";
import type { CardInstance } from "./events.js";
import { buildView, type PlayerView } from "./view.js";

export type SubmitResult =
  | { ok: true; events: GameEvent[]; pending: Question | null }
  | { ok: false; error: CommandError };

// New fields must stay JSON-serializable: makeArtifact spreads them into
// persisted replay artifacts. content is the sole exception — it carries
// functions and is stripped and replaced by {id, version} descriptors.
export interface GameConfig {
  content: ContentModule[];
  mode: string;
  players: { id: PlayerId; character: string }[];
  seed: number;
  startingHandSize?: number; // default 4
}

export class Game {
  readonly eventLog: GameEvent[] = [];
  private stack: Frame[] = [];
  private pendingQ: { frame: Frame; question: Question } | null = null;
  private questionCounter = 0;
  private expectedCards: Set<number> | null = null;
  private crashedFlag = false;

  private constructor(
    readonly state: GameState,
    readonly registry: Registry,
    readonly modeId: string = "",
  ) {}

  static forTest(state: GameState, registry: Registry, modeId = ""): Game {
    return new Game(state, registry, modeId);
  }

  static create(cfg: GameConfig): Game {
    const registry = buildRegistry(cfg.content);
    const mode = registry.mode(cfg.mode);
    if (
      cfg.players.length < mode.seats.min ||
      cfg.players.length > mode.seats.max
    )
      throw new Error("player count outside mode seat range");

    const rng = seedRng(cfg.seed);
    let instanceId = 0;
    const deck: CardInstance[] = registry
      .allCards()
      .flatMap((def) =>
        def.copies.map((c) => ({
          instanceId: ++instanceId,
          defId: def.id,
          suit: c.suit,
          rank: c.rank,
        })),
      );
    shuffle(rng, deck);

    const state = initialState({
      players: cfg.players.map((p) => {
        const ch = registry.character(p.character);
        return { id: p.id, character: { id: ch.id, maxHp: ch.maxHp, faction: ch.faction } };
      }),
      draw: deck,
      rng,
    });
    mode.setup(state);

    const g = new Game(state, registry, mode.id);
    g._setExpectedCards(new Set(deck.map((c) => c.instanceId)));
    g._emit({
      t: "game-started",
      players: cfg.players.map((p) => p.id),
      seed: cfg.seed,
      mode: mode.id,
    });
    const handSize = cfg.startingHandSize ?? 4;
    for (const p of state.players) drawCards(g, p.id, handSize);
    g._push(new TurnDirector(mode));
    g._pump();
    return g;
  }

  viewFor(id: PlayerId): PlayerView {
    return buildView(this.state, id, this.pending);
  }

  get pending(): Question | null {
    return this.pendingQ?.question ?? null;
  }
  // true after an exception escaped resolution: the game is unadvanceable
  get crashed(): boolean {
    return this.crashedFlag;
  }
  get finished(): boolean {
    return this.state.finished;
  }
  get winners(): readonly PlayerId[] {
    return this.state.winners;
  }

  _emit(e: GameEvent): void {
    applyEvent(this.state, e);
    this.eventLog.push(e);
    checkInvariants(this.state, this.expectedCards ?? undefined);
  }

  _setExpectedCards(ids: Set<number>): void {
    this.expectedCards = ids;
  }

  _push(f: Frame): void {
    if (this.stack.length >= STACK_DEPTH_CAP)
      throw new Error("invariant: resolution stack depth cap exceeded");
    this.stack.push(f);
  }

  _pop(f: Frame): void {
    const top = this.stack[this.stack.length - 1];
    if (top !== f) throw new Error("invariant: pop of non-top frame");
    this.stack.pop();
  }

  _top(): Frame | undefined {
    return this.stack[this.stack.length - 1];
  }

  // Top-down search for the nearest frame matching pred; ctx ops that must
  // reach into a specific ancestor frame (not just the frame on top) use
  // this rather than threading frame references through TriggerData — e.g.
  // ctx.lockResponse (ctx.ts) finds the CardPlayFrame for the play currently
  // mid-resolution, however deep a trigger chain has nested above it.
  _findFrame<T extends Frame>(pred: (f: Frame) => f is T): T | undefined {
    for (let i = this.stack.length - 1; i >= 0; i--) {
      const f = this.stack[i]!;
      if (pred(f)) return f;
    }
    return undefined;
  }

  _nextQuestionId(): string {
    return `q${++this.questionCounter}`;
  }

  _ask(frame: Frame, question: Question): void {
    if (this.pendingQ) throw new Error("invariant: question already pending");
    if (question.options.length === 0)
      throw new Error("invariant: question with no options");
    if (
      new Set(question.options.map((o) => o.id)).size !==
      question.options.length
    )
      throw new Error("invariant: duplicate option id");
    if (question.context) {
      question.context = structuredClone(question.context);
      if (question.context.targets) Object.freeze(question.context.targets);
      Object.freeze(question.context);
    }
    this.pendingQ = { frame, question };
    this._emit({ t: "question-asked", question });
  }

  _pump(): void {
    let iterations = 0;
    while (!this.pendingQ && !this.finished && this.stack.length > 0) {
      if (++iterations > PUMP_ITERATION_CAP)
        throw new Error("invariant: pump iteration cap exceeded");
      this._top()!.proceed(this);
    }
    if (this.finished) {
      this.stack = [];
      this.pendingQ = null;
    }
  }

  submit(cmd: Command): SubmitResult {
    if (this.crashedFlag)
      return err("game-crashed", "engine crashed mid-resolution; unadvanceable");
    if (this.finished)
      return err("game-finished", "the game is over");
    if (!this.pendingQ || this.pendingQ.question.id !== cmd.questionId)
      return err("unknown-question", `no pending question ${cmd.questionId}`);
    const q = this.pendingQ.question;
    if (q.to !== cmd.player)
      return err("not-awaiting-you", `awaiting ${q.to}`);
    const opt = q.options.find((o) => o.id === cmd.optionId);
    if (!opt) return err("unknown-option", `no option ${cmd.optionId}`);

    const startIdx = this.eventLog.length;
    const frame = this.pendingQ.frame;
    if (frame !== this._top())
      throw new Error("invariant: answering frame is not on top");
    this.pendingQ = null;
    try {
      this._emit({
        t: "answered",
        player: cmd.player,
        questionId: q.id,
        optionId: opt.id,
      });
      frame.proceed(this, opt.action);
      this._pump();
    } catch (e) {
      this.crashedFlag = true; // poison: further submits get game-crashed
      throw e;
    }
    return {
      ok: true,
      events: this.eventLog.slice(startIdx),
      pending: this.pending,
    };
  }
}

function err(
  code: CommandError["code"],
  message: string,
): { ok: false; error: CommandError } {
  return { ok: false, error: { code, message } };
}
