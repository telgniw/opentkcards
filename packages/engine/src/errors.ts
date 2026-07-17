export type CommandErrorCode =
  | "game-crashed"
  | "game-finished"
  | "not-awaiting-you"
  | "unknown-question"
  | "unknown-option";

export interface CommandError {
  code: CommandErrorCode;
  message: string;
}

export type ContentPhase =
  | "card-resolve"
  | "card-playable-when"
  | "card-target-filter"
  | "skill-effect"
  | "skill-when"
  | "mode-on-death"
  | "response-accept"
  | "response-callback"
  | "choose-callback"
  | "judgment-verdict";

export class ContentError extends Error {
  constructor(
    readonly contentId: string,
    readonly during: ContentPhase,
    readonly inner: unknown,
  ) {
    super(
      `content ${contentId} threw during ${during}: ${
        inner instanceof Error ? inner.message : String(inner)
      }`,
      { cause: inner },
    );
    this.name = "ContentError";
  }
}

// Contract: a ContentError escaping submit means the game is a diagnostic
// casualty — every event already in the log is consistent (only emitted
// events mutate state), but the game is poisoned (crashed=true) and must be
// abandoned; batch runners record it with the replay artifact.
export function guardContent<T>(
  contentId: string,
  during: ContentPhase,
  fn: () => T,
): T {
  try {
    return fn();
  } catch (e) {
    // forward-defensive: no guard nests inside another today (content
    // re-entry defers via frames)
    if (e instanceof ContentError) throw e;
    throw new ContentError(contentId, during, e);
  }
}
