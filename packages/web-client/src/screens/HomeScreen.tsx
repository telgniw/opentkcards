import { useState } from "react";
import { t } from "../labels.js";

export function HomeScreen({ error, onCreate, onJoin }: {
  error: string | null;
  onCreate: (name: string, seatCount: number) => void;
  onJoin: (name: string, code: string) => void;
}) {
  const [name, setName] = useState("player");
  const [seats, setSeats] = useState(4);
  const [code, setCode] = useState("");
  return (
    <div className="home">
      <h1>Open TK Cards</h1>
      {error && <div className="error">{error}</div>}
      <label>
        {t("ui.player-name")} <input value={name} onChange={(e) => setName(e.target.value)} maxLength={24} />
      </label>
      <label>
        {t("ui.seat-count")}{" "}
        <select value={seats} onChange={(e) => setSeats(Number(e.target.value))}>
          {[4, 5, 6, 7, 8].map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </label>
      <button disabled={name.trim().length === 0} onClick={() => onCreate(name, seats)}>{t("ui.create")}</button>
      <label>
        {t("ui.room-code")} <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={16} />
      </label>
      <button disabled={code.trim().length === 0 || name.trim().length === 0} onClick={() => onJoin(name, code.trim())}>
        {t("ui.join")}
      </button>
    </div>
  );
}
