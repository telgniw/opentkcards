import type { PlayerView } from "@opencards/server";
import { describeContext, optionDetail } from "../context.js";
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
  const q = pending.question;
  if (!q) {
    return (
      <div className="prompt dim">
        {t("ui.waiting-for")} <span className="pid">{pending.to}</span>…
      </div>
    );
  }
  const about = describeContext(q.context);
  const disabled = submitted === q.id;
  return (
    <div className="prompt">
      <div>{t(q.prompt)}</div>
      {about && <div className="about">{about}</div>}
      {error && <div className="error">{error}</div>}
      <div className="options">
        {q.options.map((o) => {
          const detail = optionDetail(view, o.action);
          const involves =
            selectedCard !== null &&
            (o.action.type === "play-card" || o.action.type === "respond-card") &&
            o.action.card === selectedCard;
          return (
            <button key={o.id} disabled={disabled} className={involves ? "highlight" : ""} onClick={() => onAnswer(q.id, o.id)}>
              {t(o.label)}
              {detail ? ` (${detail})` : ""}
            </button>
          );
        })}
      </div>
    </div>
  );
}
