import type { CardInstance } from "@opencards/server";
import { SUIT, suitColor } from "../context.js";
import { CardIcon } from "../icons.js";
import { has, t } from "../labels.js";

// The one card template (spec decision 4): the name slot renders only when
// the active label table provides card.<id>.name — absent in English
// (Plan A); a zh-TW pack fills it and the same template renders Plan B.
export function CardFace({ card, small }: { card: CardInstance; small?: boolean }) {
  const nameKey = `card.${card.defId}.name`;
  return (
    <div className={small ? "card-face small" : "card-face"}>
      <div className={`corner ${suitColor(card.suit)}`}>
        {SUIT[card.suit]}
        <br />
        {card.rank}
      </div>
      {has(nameKey) && <div className="card-name">{t(nameKey)}</div>}
      <div className="card-art">
        <CardIcon defId={card.defId} />
      </div>
      <div className="card-text">{t(`card.${card.defId}.text`)}</div>
    </div>
  );
}
