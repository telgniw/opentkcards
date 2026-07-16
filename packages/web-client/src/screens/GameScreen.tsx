import { useEffect, useState } from "react";
import type { PlayerView } from "@opencards/server";
import { nameResolver } from "../context.js";
import { t } from "../labels.js";
import { HandRow } from "../components/HandRow.js";
import { LogPanel } from "../components/LogPanel.js";
import { PromptBar } from "../components/PromptBar.js";
import { ResolutionStage } from "../components/ResolutionStage.js";
import { SeatChip } from "../components/SeatChip.js";

export function GameScreen({ view, code, names, connected, log, submitted, error, onAnswer, onLeave }: {
  view: PlayerView;
  code?: string | null;
  names: Map<number, string>;
  connected?: Map<number, boolean>;
  log: string[];
  submitted: string | null;
  error: string | null;
  onAnswer: (questionId: string, optionId: string) => void;
  onLeave: () => void;
}) {
  const [selectedCard, setSelectedCard] = useState<number | null>(null);
  // ring order comes from the seat field; the view contract says the seats
  // array order carries no meaning
  const seats = [...view.seats].sort((a, b) => a.seat - b.seat);
  const meIdx = seats.findIndex((s) => s.player === view.you);
  const me = seats[meIdx]!;
  const others = [...seats.slice(meIdx + 1), ...seats.slice(0, meIdx)];
  const q = view.pending?.question ?? null;
  const nameOf = nameResolver(view);
  // absent entries (no room-state yet, or tests that omit the prop) default
  // connected -- only an explicit false should show the offline badge
  const isConnected = (seat: number): boolean => connected?.get(seat) ?? true;

  // a redrawn card could reuse an instanceId; never let an old selection
  // silently re-arm against a new hand
  useEffect(() => {
    if (selectedCard !== null && !view.yourHand.some((c) => c.instanceId === selectedCard)) setSelectedCard(null);
  }, [view, selectedCard]);

  const answer = (questionId: string, optionId: string): void => {
    setSelectedCard(null);
    onAnswer(questionId, optionId);
  };

  // chip click: the unique enumerated option that plays the selected card
  // at this seat (never client-computed legality — spec section "Screens");
  // ignored while the current question's answer is in flight
  const pickTarget = (player: string): void => {
    if (!q || submitted === q.id || selectedCard === null) return;
    const matches = q.options.filter(
      (o) => o.action.type === "play-card" && o.action.card === selectedCard && o.action.targets.includes(player),
    );
    if (matches.length === 1) answer(q.id, matches[0]!.id);
  };

  return (
    <div className="game">
      {code && (
        <div className="room-code">
          {t("ui.room-code")}: <span className="pid">{code}</span>
        </div>
      )}
      <div className="opponents">
        {others.map((s) => (
          <SeatChip
            key={s.player}
            seat={s}
            name={names.get(s.seat)}
            acting={view.turn?.active === s.player}
            you={false}
            connected={isConnected(s.seat)}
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
          {t("ui.game-over")} — {t("ui.winners")}:{" "}
          {view.winners.map((w, i) => {
            const seat = seats.find((s) => s.player === w);
            const name = seat ? names.get(seat.seat) : undefined;
            return (
              <span key={w}>
                {i > 0 ? ", " : ""}
                {name ? `${name} · ` : ""}
                <span className="pid">{nameOf(w)}</span>
              </span>
            );
          })}
        </div>
      )}
      {!view.finished && <PromptBar view={view} submitted={submitted} error={error} selectedCard={selectedCard} onAnswer={answer} />}
      <div className="bottom">
        <SeatChip seat={me} name={names.get(me.seat)} acting={view.turn?.active === me.player} you connected={isConnected(me.seat)} />
        <HandRow hand={view.yourHand} selected={selectedCard} onSelect={setSelectedCard} />
        <button className="leave" onClick={() => { if (window.confirm(`${t("ui.leave")}?`)) onLeave(); }}>{t("ui.leave")}</button>
      </div>
    </div>
  );
}
