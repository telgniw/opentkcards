import type { RoomInfo } from "../state.js";
import { t } from "../labels.js";

export function LobbyScreen({ room, code, mySeat, onStart, onLeave }: {
  room: RoomInfo | null;
  code: string | null;
  mySeat: number | null;
  onStart: () => void;
  onLeave: () => void;
}) {
  const isHost = room !== null && mySeat !== null && room.host === mySeat;
  return (
    <div className="lobby">
      <h1>{t("ui.lobby")}</h1>
      <div>
        {t("ui.room-code")}: <b>{code ?? "?"}</b>
      </div>
      {(room?.players ?? []).map((p) => (
        <div className="seat-line" key={p.seat}>
          <span className="pid">{t("ui.seat")} {p.seat}</span>
          <span>{p.name}</span>
          {p.bot && <span className="dim">{t("ui.bot")}</span>}
          {!p.connected && <span className="dim">{t("ui.offline")}</span>}
          {room?.host === p.seat && <span className="dim">{t("ui.host")}</span>}
          {mySeat === p.seat && <span className="dim">{t("ui.you")}</span>}
        </div>
      ))}
      <div className="dim">
        {room?.players.length ?? 0} / {room?.seatCount ?? "?"}
      </div>
      {isHost && <button onClick={onStart}>{t("ui.start")}</button>}
      <button className="leave" onClick={onLeave}>{t("ui.leave")}</button>
    </div>
  );
}
