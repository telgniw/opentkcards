import type { ContentModule } from "../src/content.js";

export const fixtures: ContentModule = {
  id: "fx",
  version: "0.0.1",
  cards: [
    // 24 blank cards so draw/discard/reshuffle have material to work with
    {
      id: "fx-blank",
      type: "basic",
      copies: Array.from({ length: 24 }, (_, i) => ({
        suit: (["spade", "heart", "club", "diamond"] as const)[i % 4]!,
        rank: (i % 13) + 1,
      })),
      targets: { count: 0 },
      playableWhen: () => false, // cannot be played; deck filler for now
      resolve: () => {},
    },
  ],
  characters: [{ id: "fx-vanilla", maxHp: 4, skills: [] }],
  modes: [
    {
      id: "fx-mode",
      seats: { min: 2, max: 8 },
      setup: (state) => {
        for (const p of state.players)
          p.role =
            p.seat === 0
              ? { id: "fx-lord", revealed: true }
              : { id: "fx-agent", revealed: false };
      },
      phases: [
        { id: "draw", run: (ctx, p) => ctx.draw(p, 2) },
        { id: "play", run: (ctx, p) => ctx.playLoop(p) },
        {
          id: "discard",
          run: (ctx, p) => ctx.enforceHandLimit(p, ctx.hpOf(p)),
        },
      ],
      onDeath: (state) => {
        const alive = state.players.filter((p) => p.alive);
        return alive.length === 1 ? { winners: [alive[0]!.id] } : null;
      },
    },
  ],
};
