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

export class ContentError extends Error {
  constructor(
    readonly contentId: string,
    readonly during: string,
    readonly inner: unknown,
  ) {
    super(
      `content ${contentId} threw during ${during}: ${
        inner instanceof Error ? inner.message : String(inner)
      }`,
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
  during: string,
  fn: () => T,
): T {
  try {
    return fn();
  } catch (e) {
    if (e instanceof ContentError) throw e;
    throw new ContentError(contentId, during, e);
  }
}
