import { useState } from "react";
import type { PlayerView } from "@opencards/server";
import { t } from "../labels.js";
import { HandRow } from "../components/HandRow.js";
import { LogPanel } from "../components/LogPanel.js";
import { PromptBar } from "../components/PromptBar.js";
import { ResolutionStage } from "../components/ResolutionStage.js";
import { SeatChip } from "../components/SeatChip.js";

export function GameScreen({ view, names, log, submitted, error, onAnswer, onLeave }: {
  view: PlayerView;
  names: Map<number, string>;
  log: string[];
  submitted: string | null;
  error: string | null;
  onAnswer: (questionId: string, optionId: string) => void;
  onLeave: () => void;
}) {
  const [selectedCard, setSelectedCard] = useState<number | null>(null);
  const meIdx = view.seats.findIndex((s) => s.player === view.you);
  const me = view.seats[meIdx]!;
  const others = [...view.seats.slice(meIdx + 1), ...view.seats.slice(0, meIdx)];
  const q = view.pending?.question ?? null;

  const answer = (questionId: string, optionId: string): void => {
    setSelectedCard(null);
    onAnswer(questionId, optionId);
  };

  // chip click: the unique enumerated option that plays the selected card
  // at this seat (never client-computed legality — spec section "Screens")
  const pickTarget = (player: string): void => {
    if (!q || selectedCard === null) return;
    const matches = q.options.filter(
      (o) => o.action.type === "play-card" && o.action.card === selectedCard && o.action.targets.includes(player),
    );
    if (matches.length === 1) answer(q.id, matches[0]!.id);
  };

  return (
    <div className="game">
      <div className="opponents">
        {others.map((s) => (
          <SeatChip
            key={s.player}
            seat={s}
            name={names.get(s.seat)}
            acting={view.turn?.active === s.player}
            you={false}
            onPick={() => pickTarget(s.player)}
          />
        ))}
      </div>
      <div className="middle">
        <ResolutionStage view={view} />
        <LogPanel lines={log} />
      </div>
      {view.finished && (
        <div className="banner">
          {t("ui.game-over")} — {t("ui.winners")}: {view.winners.join(", ")}
        </div>
      )}
      {!view.finished && <PromptBar view={view} submitted={submitted} error={error} selectedCard={selectedCard} onAnswer={answer} />}
      <div className="bottom">
        <SeatChip seat={me} name={names.get(me.seat)} acting={view.turn?.active === me.player} you />
        <HandRow hand={view.yourHand} selected={selectedCard} onSelect={setSelectedCard} />
        <button className="leave" onClick={onLeave}>{t("ui.leave")}</button>
      </div>
    </div>
  );
}
