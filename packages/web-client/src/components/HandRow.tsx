import type { CardInstance } from "@opencards/server";
import { t } from "../labels.js";
import { CardFace } from "./CardFace.js";

export function HandRow({ hand, selected, onSelect }: {
  hand: CardInstance[];
  selected: number | null;
  onSelect: (instanceId: number | null) => void;
}) {
  return (
    <div className="hand-row">
      {hand.length === 0 && <div className="dim">{t("ui.empty-hand")}</div>}
      {hand.map((c) => (
        <div
          key={c.instanceId}
          className={c.instanceId === selected ? "hand-card selected" : "hand-card"}
          onClick={() => onSelect(c.instanceId === selected ? null : c.instanceId)}
        >
          <CardFace card={c} />
        </div>
      ))}
    </div>
  );
}
