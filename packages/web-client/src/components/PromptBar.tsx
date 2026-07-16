import type { PlayerView } from "@opencards/server";
import { describeContext, nameResolver, optionDetail } from "../context.js";
import { t } from "../labels.js";

export function PromptBar({ view, submitted, error, selectedCard, onAnswer }: {
  view: PlayerView;
  submitted: string | null;
  error: string | null;
  selectedCard: number | null;
  onAnswer: (questionId: string, optionId: string) => void;
}) {
  const pending = view.pending;
  if (!pending) return null;
  const nameOf = nameResolver(view);
  const q = pending.question;
  if (!q) {
    return (
      <div className="prompt dim">
        {t("ui.waiting-for")} <span className="pid">{nameOf(pending.to)}</span>…
      </div>
    );
  }
  const about = describeContext(q.context, nameOf);
  const disabled = submitted === q.id;
  return (
    <div className="prompt">
      <div>{t(q.prompt)}</div>
      {about && <div className="about">{about}</div>}
      {error && <div className="error">{error}</div>}
      <div className="options">
        {q.options.map((o) => {
          const detail = optionDetail(view, o.action, nameOf);
          const involves =
            selectedCard !== null &&
            (o.action.type === "play-card" || o.action.type === "respond-card") &&
            o.action.card === selectedCard;
          return (
            <button key={o.id} disabled={disabled} className={involves ? "highlight" : ""} onClick={() => onAnswer(q.id, o.id)}>
              {o.label.startsWith("seat.") ? (
                <span className="pid">{nameOf(o.label.slice("seat.".length))}</span>
              ) : (
                t(o.label)
              )}
              {detail ? ` (${detail})` : ""}
            </button>
          );
        })}
      </div>
    </div>
  );
}
