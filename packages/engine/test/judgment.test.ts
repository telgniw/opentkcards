import { describe, expect, it } from "vitest";
import { Game, RandomAgent, type Command } from "../src/index.js";
import { JudgmentFrame } from "../src/judgment.js";
import { fireTriggers } from "../src/triggers.js";
import { buildView } from "../src/view.js";
import { hashEvents, makeArtifact, replayArtifact } from "../src/replay.js";
import { effectiveSuit } from "../src/suit.js";
import { bareGame } from "./helpers.js";
import { fixtures } from "./fixtures.js";
import type { CardInstance } from "../src/events.js";

function card(instanceId: number, defId = "fx-blank"): CardInstance {
  return { instanceId, defId, suit: "spade", rank: 5 };
}

describe("JudgmentFrame", () => {
  it("reveal: top draw card lands in resolution (reason judgment); view shows playedBy null", () => {
    const g = bareGame(["p1", "p2"]);
    g.state.draw.push(card(1));
    let seenResolution: ReturnType<typeof buildView>["resolution"] | null = null;
    g._push(
      new JudgmentFrame("p1", "judgment", () => {
        // captured mid-judgment: the card is still in resolution here
        seenResolution = buildView(g.state, "p1", null).resolution;
      }, "test"),
    );
    g._pump();
    expect(seenResolution).toEqual([{ card: card(1), playedBy: null, targets: [] }]);
    const revealed = g.eventLog.find(
      (e) =>
        e.t === "cards-moved" &&
        e.from.zone === "draw" &&
        e.to.zone === "resolution",
    );
    expect(revealed).toMatchObject({ reason: "judgment", cards: [1] });
  });

  it("onVerdict receives the exact revealed card (instanceId match)", () => {
    const g = bareGame(["p1", "p2"]);
    g.state.draw.push(card(7));
    let received: CardInstance | undefined;
    g._push(
      new JudgmentFrame(
        "p1",
        "judgment",
        (c) => {
          received = c;
        },
        "test",
      ),
    );
    g._pump();
    expect(received?.instanceId).toBe(7);
  });

  it("after the verdict, the card moves resolution -> discard (reason judgment-done)", () => {
    const g = bareGame(["p1", "p2"]);
    g.state.draw.push(card(3));
    g._push(new JudgmentFrame("p1", "judgment", () => {}, "test"));
    g._pump();
    expect(g.state.resolution).toHaveLength(0);
    expect(g.state.discard.map((c) => c.instanceId)).toEqual([3]);
    const moved = g.eventLog.find((e) => e.t === "cards-moved" && e.reason === "judgment-done");
    expect(moved).toMatchObject({
      cards: [3],
      from: { zone: "resolution" },
      to: { zone: "discard" },
    });
  });

  it("empty draw + non-empty discard: reshuffles first, then the judgment proceeds", () => {
    const g = bareGame(["p1", "p2"]);
    g.state.discard.push(card(11), card(12));
    g._push(new JudgmentFrame("p1", "judgment", () => {}, "test"));
    g._pump();
    const reshuffleIdx = g.eventLog.findIndex((e) => e.t === "deck-reshuffled");
    const revealIdx = g.eventLog.findIndex(
      (e) => e.t === "cards-moved" && e.reason === "judgment",
    );
    expect(reshuffleIdx).toBeGreaterThanOrEqual(0);
    expect(revealIdx).toBeGreaterThan(reshuffleIdx);
    // one of {11,12} was revealed and discarded; the other sits in draw
    expect(g.state.draw).toHaveLength(1);
    expect(g.state.discard).toHaveLength(1);
    expect([11, 12]).toContain(g.state.discard[0]!.instanceId);
  });

  it("fizzles when draw AND discard are both empty: no events, onVerdict never called, no stuck frame", () => {
    const g = bareGame(["p1", "p2"]);
    let called = false;
    g._push(
      new JudgmentFrame(
        "p1",
        "judgment",
        () => {
          called = true;
        },
        "test",
      ),
    );
    const before = g.eventLog.length;
    g._pump();
    expect(called).toBe(false);
    expect(g.eventLog.length).toBe(before); // no events emitted for the judgment
    expect(g.pending).toBeNull();
    expect(g.crashed).toBe(false);
  });

  it("wires through content: ctx.judge (fx-augur) reveals with reason judgment and the onVerdict draw lands", () => {
    const g = Game.create({
      content: [fixtures],
      mode: "fx-mode",
      players: [
        { id: "p1", character: "fx-seer" },
        { id: "p2", character: "fx-vanilla" },
      ],
      seed: 1,
    });
    const q = g.pending!;
    // exclude fx-pick: its resolve opens its own choose question, which
    // would still be pending after this one submit and confuse the
    // single-play assertion below; every other count:0 fixture card
    // resolves synchronously (a plain draw or a self-equip)
    const play = q.options.find(
      (o) =>
        o.action.type === "play-card" &&
        o.action.targets.length === 0 &&
        o.label !== "card.fx-pick",
    );
    expect(play).toBeDefined(); // fail loudly rather than pass vacuously
    const r = g.submit({ player: "p1", questionId: q.id, optionId: play!.id });
    expect(r.ok).toBe(true);
    const revealIdx = g.eventLog.findIndex(
      (e) => e.t === "cards-moved" && e.reason === "judgment",
    );
    const doneIdx = g.eventLog.findIndex(
      (e) => e.t === "cards-moved" && e.reason === "judgment-done",
    );
    expect(revealIdx).toBeGreaterThanOrEqual(0);
    expect(doneIdx).toBeGreaterThan(revealIdx);
    // the onVerdict callback (ctx.draw(ctx.owner, 1)) ran strictly between
    // reveal and discard: proves ctx.judge's verdict step actually reached
    // content, not just that the frame's own bookkeeping events fired
    const verdictDrawBetween = g.eventLog
      .slice(revealIdx + 1, doneIdx)
      .some(
        (e) =>
          e.t === "cards-moved" &&
          e.reason === "draw" &&
          e.to.zone === "hand" &&
          e.to.owner === "p1",
      );
    expect(verdictDrawBetween).toBe(true);
  });

  // T5 entry-criterion: a judgment-card suit read must go through
  // ctx.effectiveSuit(JUDGING player, CURRENT card), not card.suit directly.
  // fx-trickster carries both fx-suit-swap (spade -> heart override) and
  // fx-suit-judge (a judge-triggering skill whose onVerdict reads the
  // revealed card's suit via ctx.effectiveSuit and draws 2 iff that reads
  // heart, else 1). Base-set has no judgment consumer until Task 7, so this
  // is driven at the engine level with fixture content.
  it("judging player's suit-override modifier reads a spade judgment card as heart in the verdict", () => {
    const g = bareGame(["p1", "p2"], ["fx-trickster", "fx-vanilla"]);
    // filler cards underneath so onVerdict's own draw(2) has material once
    // the judgment reveal itself has consumed the top card
    g.state.draw.push(
      { instanceId: 501, defId: "fx-blank", suit: "club", rank: 2 },
      { instanceId: 502, defId: "fx-blank", suit: "club", rank: 3 },
      { instanceId: 500, defId: "fx-blank", suit: "spade", rank: 1 }, // top: revealed
    );
    const before = g.state.players[0]!.hand.length;
    fireTriggers(g, "after-card-played", {
      playedCard: {
        player: "p1",
        card: { instanceId: 99, defId: "fx-blank", suit: "spade", rank: 2 },
        targets: [],
      },
    });
    g._pump();
    // drew 2, not 1: the SPADE judgment card verdicted as heart because the
    // judging player (p1 = fx-trickster) carries the suit-override modifier
    expect(g.state.players[0]!.hand.length).toBe(before + 2);
    expect(g.state.discard.some((c) => c.instanceId === 500)).toBe(true);
  });

  // T4 review entry criterion (rider 2a), doubled with rider 1's context
  // pin per the task note: fx-swapper carries fx-judge-swap (an optional
  // on-judgment-revealed MODIFY skill that moves the old card to discard, a
  // hand card into resolution, and reassigns ctx.judgment.card) alongside
  // fx-suit-swap (the T5 suit-override modifier), so this single scenario
  // locks: the skill-offer's context names the judged card + judging player
  // BEFORE the swap; the verdict receives the REPLACEMENT card, not the
  // originally revealed one; and the replacement's suit is still read
  // through the judging player's own override (spade -> heart) even though
  // it entered resolution well after that player's modifiers were fixed.
  it("T4 contract: an on-judgment-revealed modify skill swaps the judgment card; the offer names the judged card and the verdict + suit-read see the replacement", () => {
    const g = bareGame(["p1", "p2"], ["fx-swapper", "fx-vanilla"]);
    const original: CardInstance = { instanceId: 810, defId: "fx-blank", suit: "heart", rank: 4 };
    const replacement: CardInstance = { instanceId: 811, defId: "fx-blank", suit: "spade", rank: 9 };
    g.state.draw.push(original);
    g.state.players[0]!.hand.push(replacement);
    let received: CardInstance | undefined;
    g._push(
      new JudgmentFrame("p1", "judgment", (c) => { received = c; }, "test"),
    );
    g._pump();
    const q = g.pending!;
    expect(q.kind).toBe("skill-offer");
    // rider 1: the offer's context names the card under judgment and whose it is
    expect(q.context).toEqual({ card: original, source: "p1" });
    const r = g.submit({ player: "p1", questionId: q.id, optionId: "yes" });
    expect(r.ok).toBe(true);
    // the verdict saw the REPLACEMENT, not the originally revealed card
    expect(received?.instanceId).toBe(811);
    // the replaced card left immediately for discard (not held for the
    // frame's own closing judgment-done move, which now applies to 811)
    expect(g.state.discard.some((c) => c.instanceId === 810)).toBe(true);
    expect(g.state.resolution.some((c) => c.instanceId === 810)).toBe(false);
    // suit-view consequence (T5 contract): the REPLACEMENT is a raw spade,
    // but reads as heart through the judging player's own suit-override
    expect(received?.suit).toBe("spade");
    expect(effectiveSuit(g.state, g.registry, "p1", received!)).toBe("heart");
  });

  // T4 review entry criterion (rider 2b): fx-claimer carries fx-judge-claim,
  // an optional after-judgment CLAIM skill that moves the still-resolving
  // judgment card into its own judging player's hand. Locks the other half
  // of the T4 contract JudgmentFrame's doc comment promises: the frame's
  // closing discard stage re-resolves from state and, finding nothing left
  // in resolution, skips the move entirely (no judgment-done event at all).
  it("T4 contract: an after-judgment claim skill moves the judgment card to a hand; the frame's final discard is skipped", () => {
    const g = bareGame(["p1", "p2"], ["fx-claimer", "fx-vanilla"]);
    g.state.draw.push(card(900));
    g._push(new JudgmentFrame("p1", "judgment", () => {}, "test"));
    g._pump();
    const q = g.pending!;
    expect(q.kind).toBe("skill-offer");
    const r = g.submit({ player: "p1", questionId: q.id, optionId: "yes" });
    expect(r.ok).toBe(true);
    expect(g.state.players[0]!.hand.some((c) => c.instanceId === 900)).toBe(true);
    expect(g.state.discard.some((c) => c.instanceId === 900)).toBe(false);
    expect(g.state.resolution).toHaveLength(0);
    expect(
      g.eventLog.some((e) => e.t === "cards-moved" && e.reason === "judgment-done"),
    ).toBe(false);
  });

  it("replay determinism: a config+commands replay of a judgment scenario yields an identical event log", async () => {
    let seed = 0;
    let seeded: Game | null = null;
    let playOptionId = "";
    for (seed = 1; seed < 500; seed++) {
      const cand = Game.create({
        content: [fixtures],
        mode: "fx-mode",
        players: [
          { id: "p1", character: "fx-seer" },
          { id: "p2", character: "fx-vanilla" },
        ],
        seed,
      });
      const q = cand.pending!;
      // exclude fx-pick: see the "wires through content" test above for why
      const play = q.options.find(
        (o) =>
          o.action.type === "play-card" &&
          o.action.targets.length === 0 &&
          o.label !== "card.fx-pick",
      );
      if (play) {
        seeded = cand;
        playOptionId = play.id;
        break;
      }
    }
    expect(seeded).not.toBeNull();
    const g = seeded!;
    const config = {
      content: [fixtures],
      mode: "fx-mode",
      players: [
        { id: "p1", character: "fx-seer" },
        { id: "p2", character: "fx-vanilla" },
      ],
      seed,
    };
    const commands: Command[] = [];
    const q0 = g.pending!;
    const cmd0 = { player: "p1", questionId: q0.id, optionId: playOptionId };
    const r0 = g.submit(cmd0);
    expect(r0.ok).toBe(true);
    commands.push(cmd0);
    expect(
      g.eventLog.some((e) => e.t === "cards-moved" && e.reason === "judgment"),
    ).toBe(true); // guard: the scenario actually engaged the judgment mechanic

    const agent = new RandomAgent(3);
    let guard = 0;
    while (!g.finished && g.pending && guard++ < 300) {
      const qq = g.pending;
      const view = g.viewFor(qq.to);
      const a = await agent.decide(view, view.pending!.question!);
      const cmd = { player: qq.to, questionId: a.questionId, optionId: a.optionId };
      const rr = g.submit(cmd);
      expect(rr.ok).toBe(true);
      commands.push(cmd);
    }

    const artifact = makeArtifact(config, commands);
    const events = replayArtifact(artifact, [fixtures]);
    expect(hashEvents(events)).toBe(hashEvents([...g.eventLog]));
  });
});
