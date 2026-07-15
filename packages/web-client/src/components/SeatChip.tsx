import type { PlayerView } from "@opencards/server";
import { cardLabel } from "../context.js";
import { t } from "../labels.js";

type Seat = PlayerView["seats"][number];

export function SeatChip({ seat, name, acting, you, onPick }: {
  seat: Seat;
  name?: string;
  acting: boolean;
  you: boolean;
  onPick?: () => void;
}) {
  const cls = ["chip", acting ? "acting" : "", seat.alive ? "" : "dead", you ? "you" : ""].filter(Boolean).join(" ");
  return (
    <div className={cls} onClick={onPick} role={onPick ? "button" : undefined}>
      <div>
        <span className="pid">{seat.player}</span>
        {name ? ` · ${name}` : ""} · {t(`char.${seat.character.id}`)}
      </div>
      <div>
        <span className="hp">{"♥".repeat(Math.max(0, seat.hp))}</span>
        <span className="hp-empty">{"♥".repeat(Math.max(0, seat.maxHp - seat.hp))}</span>
        {" · "}
        {t("ui.hand")} {seat.handCount}
        {" · "}
        {t("ui.role")} {seat.role ? t(`role.${seat.role}`) : "?"}
        {!seat.alive && <b className="dead-tag"> {t("ui.dead")}</b>}
        {acting && <b className="acting-tag"> {t("ui.acting")}</b>}
      </div>
      {seat.equipment.length > 0 && <div className="eq">{seat.equipment.map(cardLabel).join(", ")}</div>}
      {seat.delayed.length > 0 && <div className="eq">⌛ {seat.delayed.map(cardLabel).join(", ")}</div>}
    </div>
  );
}
