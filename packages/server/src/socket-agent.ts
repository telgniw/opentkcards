import type { Agent, AgentAnswer, PlayerView, Question } from "@opencards/engine";

interface PendingDecision {
  resolve: (a: AgentAnswer) => void;
  view: PlayerView;
  question: Question;
}

// Bridges one human seat to the room's drive loop. decide() parks a promise
// that handleAnswer -> deliver() resolves; disconnect starts a grace timer
// that hands the CURRENT question (and, until resume, every later one) to
// the fallback agent.
export class SocketAgent implements Agent {
  private pending: PendingDecision | null = null;
  private connected = true;
  private graceExpired = false;
  private graceTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private fallback: Agent, private graceMs: number) {}

  decide(view: PlayerView, question: Question): Promise<AgentAnswer> {
    if (!this.connected && this.graceExpired)
      return this.fallback.decide(view, question);
    return new Promise((resolve) => {
      this.pending = { resolve, view, question };
    });
  }

  // false: no question is currently waiting on this seat, or questionId is
  // stale (a late answer to a question that already moved on). deliver() is
  // the boundary for untrusted client messages, so it must not let a
  // mismatched id resolve whatever happens to be pending right now.
  deliver(questionId: string, optionId: string): boolean {
    if (!this.pending || this.pending.question.id !== questionId) return false;
    const { resolve } = this.pending;
    this.pending = null;
    resolve({ questionId, optionId });
    return true;
  }

  onDisconnect(): void {
    if (!this.connected) return;
    this.connected = false;
    this.graceTimer = setTimeout(() => {
      this.graceExpired = true;
      if (this.pending) {
        const p = this.pending;
        this.pending = null;
        void this.fallback.decide(p.view, p.question).then((a) => p.resolve(a));
      }
    }, this.graceMs);
  }

  onResume(): void {
    if (this.graceTimer) clearTimeout(this.graceTimer);
    this.graceTimer = null;
    this.connected = true;
    this.graceExpired = false;
  }

  // room teardown: kill the grace timer so a closed room never holds the
  // process open (a parked decide() promise is harmless, a timer is not)
  dispose(): void {
    if (this.graceTimer) clearTimeout(this.graceTimer);
    this.graceTimer = null;
  }
}
