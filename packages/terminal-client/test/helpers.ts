import type { CardInstance, PlayerView } from "@opencards/server";

export const mkCard = (instanceId: number, defId: string, suit: CardInstance["suit"] = "club", rank = 9): CardInstance => ({
  instanceId,
  defId,
  suit,
  rank,
});

export function mkView(over: Partial<PlayerView> = {}): PlayerView {
  return {
    you: "seat-0",
    seats: [
      {
        player: "seat-0",
        seat: 0,
        character: { id: "warlord", maxHp: 4, faction: "neutral" },
        hp: 4,
        maxHp: 4,
        alive: true,
        handCount: 1,
        equipment: [],
        delayed: [],
        role: "leader",
      },
      {
        player: "seat-2",
        seat: 2,
        character: { id: "deflector", maxHp: 3, faction: "east" },
        hp: 2,
        maxHp: 3,
        alive: true,
        handCount: 4,
        equipment: [],
        delayed: [],
        role: null,
      },
    ],
    yourHand: [mkCard(5, "dodge", "heart", 2)],
    resolution: [],
    drawPileCount: 18,
    discardPile: [],
    turn: { active: "seat-0", phase: "play" },
    pending: null,
    finished: false,
    winners: [],
    ...over,
  };
}
