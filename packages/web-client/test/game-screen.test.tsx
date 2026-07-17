// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { GameScreen } from "../src/screens/GameScreen.js";
import { resetLabels } from "../src/labels.js";
import { mkCard, mkView } from "./helpers.js";

// jsdom does not implement Element.scrollTo (jsdom/jsdom#1695); LogPanel
// calls it on every render to keep the tail of the log in view.
if (typeof Element.prototype.scrollTo !== "function") {
  Element.prototype.scrollTo = () => {};
}

afterEach(() => {
  cleanup();
  resetLabels();
});

const noop = () => {};

describe("GameScreen", () => {
  it("renders opponents in ring order starting after you, plus stage and hand", () => {
    // you = seat-0 (helpers default); ring: 2 comes before 4? helpers' view
    // has seats 0 and 2; extend with a third to check ordering
    const v = mkView();
    const { container } = render(<GameScreen view={v} names={new Map()} log={[]} submitted={null} error={null} onLeave={noop} onAnswer={noop} />);
    expect(container.querySelectorAll(".chip:not(.you)").length).toBe(v.seats.length - 1);
    expect(container.querySelector(".stage")).not.toBeNull();
    expect(container.querySelector(".hand-row")).not.toBeNull();
    expect(container.textContent).not.toMatch(/seat-\d/);
  });

  it("attributes the resolving card from view.resolution using character names, not seat-N", () => {
    const v = mkView({
      resolution: [{ card: mkCard(17, "attack", "club", 9), playedBy: "seat-0", targets: ["seat-2"] }],
    });
    const { container } = render(<GameScreen view={v} names={new Map()} log={[]} submitted={null} error={null} onLeave={noop} onAnswer={noop} />);
    expect(screen.getByText(/Attack ♣9/)).toBeTruthy();
    expect(screen.getAllByText(/Deflector/).length).toBeGreaterThan(0); // seat-2's character
    expect(container.textContent).not.toMatch(/seat-\d/);
  });

  it("renders one button per option, no auto-submit, and disables after submit", () => {
    const onAnswer = vi.fn();
    const q = {
      id: "q1",
      to: "seat-0",
      kind: "response-window",
      prompt: "q.respond-dodge",
      options: [{ id: "o1", label: "opt.pass", action: { type: "pass" as const } }],
    };
    const v = mkView({ pending: { to: "seat-0", question: q } });
    const { rerender } = render(<GameScreen view={v} names={new Map()} log={[]} submitted={null} error={null} onLeave={noop} onAnswer={onAnswer} />);
    const btn = screen.getByRole("button", { name: "Pass" });
    expect(onAnswer).not.toHaveBeenCalled(); // single option, still a click away
    fireEvent.click(btn);
    expect(onAnswer).toHaveBeenCalledWith("q1", "o1");
    rerender(<GameScreen view={v} names={new Map()} log={[]} submitted="q1" error={null} onLeave={noop} onAnswer={onAnswer} />);
    expect((screen.getByRole("button", { name: "Pass" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("shows who is being waited for when the question is elsewhere, by character name", () => {
    const v = mkView({ pending: { to: "seat-2", question: null } });
    const { container } = render(<GameScreen view={v} names={new Map()} log={[]} submitted={null} error={null} onLeave={noop} onAnswer={noop} />);
    expect(screen.getByText(/waiting for/)).toBeTruthy();
    expect(screen.getAllByText(/Deflector/).length).toBeGreaterThan(0); // seat-2's character
    expect(container.textContent).not.toMatch(/seat-\d/);
  });

  it("game over shows the winners banner with the character name", () => {
    const v = mkView({ finished: true, winners: ["seat-0"] });
    const { container } = render(<GameScreen view={v} names={new Map()} log={[]} submitted={null} error={null} onLeave={noop} onAnswer={noop} />);
    expect(screen.getByText(/Winners/)).toBeTruthy();
    expect(screen.getAllByText(/Warlord/).length).toBeGreaterThan(0); // seat-0's character
    expect(container.textContent).not.toMatch(/seat-\d/);
  });

  it("winners banner shows lobby name alongside the character name when known", () => {
    const v = mkView({ finished: true, winners: ["seat-0"] });
    render(<GameScreen view={v} names={new Map([[0, "agy"]])} log={[]} submitted={null} error={null} onLeave={noop} onAnswer={noop} />);
    const banner = screen.getByText(/Winners/).closest(".banner")!;
    expect(banner.textContent).toContain("agy");
    expect(banner.textContent).toContain("Warlord");
  });

  it("clicking a hand card then a target chip answers with the matching option", () => {
    const onAnswer = vi.fn();
    const attack = mkCard(5, "attack", "spade", 7);
    const q = {
      id: "q2",
      to: "seat-0",
      kind: "play-phase-action",
      prompt: "q.play-or-pass",
      options: [
        { id: "o1", label: "card.attack", action: { type: "play-card" as const, card: 5, targets: ["seat-2"] } },
        { id: "o2", label: "opt.pass", action: { type: "pass" as const } },
      ],
    };
    const v = mkView({ yourHand: [attack], pending: { to: "seat-0", question: q } });
    const { container } = render(<GameScreen view={v} names={new Map()} log={[]} submitted={null} error={null} onLeave={noop} onAnswer={onAnswer} />);
    fireEvent.click(container.querySelector(".hand-row .card-face")!);
    fireEvent.click(container.querySelector(".chip:not(.you)")!);
    expect(onAnswer).toHaveBeenCalledWith("q2", "o1");
  });

  it("derives ring order from the seat field, not seats array order", () => {
    // characters are dealt unique per player (locked decision), so distinct
    // character ids double as the order fingerprint now that chips no
    // longer render the raw seat-N id
    const mk = (n: number, characterId: string) => ({
      player: `seat-${n}`,
      seat: n,
      character: { id: characterId, maxHp: 4, faction: "test-faction" },
      hp: 4,
      maxHp: 4,
      alive: true,
      handCount: 1,
      equipment: [],
      delayed: [],
      role: null,
    });
    // you = seat 1 (middle); array deliberately shuffled — the view contract
    // says array order carries no meaning, only the seat field does
    const v = mkView({
      you: "seat-1",
      seats: [mk(0, "warlord"), mk(2, "deflector"), mk(1, "abstainer")],
    });
    const { container } = render(<GameScreen view={v} names={new Map()} log={[]} submitted={null} error={null} onLeave={noop} onAnswer={noop} />);
    const chips = [...container.querySelectorAll(".chip:not(.you)")];
    expect(chips.length).toBe(2);
    expect(chips[0]!.textContent).toContain("Deflector"); // seat-2
    expect(chips[1]!.textContent).toContain("Warlord"); // seat-0
    expect(container.textContent).not.toMatch(/seat-\d/);
  });

  it("ignores chip clicks while the answer is submitted", () => {
    const onAnswer = vi.fn();
    const attack = mkCard(5, "attack", "spade", 7);
    const q = {
      id: "q2",
      to: "seat-0",
      kind: "play-phase-action",
      prompt: "q.play-or-pass",
      options: [
        { id: "o1", label: "card.attack", action: { type: "play-card" as const, card: 5, targets: ["seat-2"] } },
        { id: "o2", label: "opt.pass", action: { type: "pass" as const } },
      ],
    };
    const v = mkView({ yourHand: [attack], pending: { to: "seat-0", question: q } });
    const { container } = render(<GameScreen view={v} names={new Map()} log={[]} submitted="q2" error={null} onLeave={noop} onAnswer={onAnswer} />);
    fireEvent.click(container.querySelector(".hand-row .card-face")!);
    fireEvent.click(container.querySelector(".chip:not(.you)")!);
    expect(onAnswer).not.toHaveBeenCalled();
  });

  it("shows the room code when provided, so a dropped player can recover it", () => {
    const v = mkView();
    const { container } = render(<GameScreen view={v} code="ABCDE" names={new Map()} log={[]} submitted={null} error={null} onLeave={noop} onAnswer={noop} />);
    expect(container.querySelector(".room-code")?.textContent).toContain("ABCDE");
  });

  it("renders no room-code element when the code is not provided", () => {
    const v = mkView();
    const { container } = render(<GameScreen view={v} names={new Map()} log={[]} submitted={null} error={null} onLeave={noop} onAnswer={noop} />);
    expect(container.querySelector(".room-code")).toBeNull();
  });

  it("SeatChip shows the offline badge when its connected prop is false, and not when true", () => {
    const v = mkView();
    const connected = new Map([[0, true], [2, false]]);
    const { container } = render(<GameScreen view={v} names={new Map()} connected={connected} log={[]} submitted={null} error={null} onLeave={noop} onAnswer={noop} />);
    const meChip = container.querySelector(".chip.you")!;
    const opponentChip = container.querySelector(".chip:not(.you)")!;
    expect(meChip.textContent).not.toMatch(/offline/);
    expect(opponentChip.textContent).toMatch(/offline/);
  });

  it("asks for confirmation before leaving", () => {
    const onLeave = vi.fn();
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(false);
    const v = mkView();
    render(<GameScreen view={v} names={new Map()} log={[]} submitted={null} error={null} onLeave={onLeave} onAnswer={noop} />);
    const btn = screen.getByRole("button", { name: "Leave" });
    fireEvent.click(btn);
    expect(onLeave).not.toHaveBeenCalled();
    confirmSpy.mockReturnValue(true);
    fireEvent.click(btn);
    expect(onLeave).toHaveBeenCalledTimes(1);
    confirmSpy.mockRestore();
  });

  // Coverage note from Task 7 review: PromptBar's optionDetail path for an
  // untargeted play-card option (e.g. heal with no targets) hits routinely
  // but wasn't exercised by any pinned test — cover it here.
  it("renders an untargeted play-card option with its card detail and no arrow, and answers on click", () => {
    const onAnswer = vi.fn();
    const heal = mkCard(9, "heal", "heart", 3);
    const q = {
      id: "q3",
      to: "seat-0",
      kind: "play-phase-action",
      prompt: "q.play-or-pass",
      options: [
        { id: "o1", label: "card.heal", action: { type: "play-card" as const, card: 9, targets: [] } },
        { id: "o2", label: "opt.pass", action: { type: "pass" as const } },
      ],
    };
    const v = mkView({ yourHand: [heal], pending: { to: "seat-0", question: q } });
    render(<GameScreen view={v} names={new Map()} log={[]} submitted={null} error={null} onLeave={noop} onAnswer={onAnswer} />);
    const btn = screen.getByRole("button", { name: /Heal/ });
    expect(btn.textContent).toContain("Heal ♥3");
    expect(btn.textContent).not.toMatch(/→/);
    fireEvent.click(btn);
    expect(onAnswer).toHaveBeenCalledWith("q3", "o1");
  });

  // CL10: hand can empty out mid-game (all cards played); HandRow renders a
  // dim "empty" label in that case but no test had ever pinned it, and the
  // state has never been seen in a live playtest — verify the label shows,
  // no card faces render, and an empty hand does not suppress the prompt.
  it("shows the empty-hand label and no card faces when yourHand is empty, without suppressing the prompt", () => {
    const q = {
      id: "q5",
      to: "seat-0",
      kind: "play-phase-action",
      prompt: "q.play-or-pass",
      options: [{ id: "o1", label: "opt.pass", action: { type: "pass" as const } }],
    };
    const v = mkView({ yourHand: [], pending: { to: "seat-0", question: q } });
    const { container } = render(<GameScreen view={v} names={new Map()} log={[]} submitted={null} error={null} onLeave={noop} onAnswer={noop} />);
    expect(container.querySelector(".hand-row")?.textContent).toContain("empty");
    expect(container.querySelectorAll(".hand-row .card-face").length).toBe(0);
    expect(screen.getByRole("button", { name: "Pass" })).toBeTruthy();
  });

  // CL9-label: server-built choice menus (damage-redirect transfer target,
  // give-card receivers) label options "seat.<playerId>" — the option
  // button must resolve that to the seat's character name, same as every
  // other player reference in this client, not the raw seat id.
  it("resolves a seat.<id> option label to the seat's character name, not the raw id", () => {
    const onAnswer = vi.fn();
    const q = {
      id: "q4",
      to: "seat-0",
      kind: "choose",
      prompt: "q.pick-transfer-target",
      options: [
        { id: "seat-2", label: "seat.seat-2", action: { type: "choose" as const, value: "seat-2" } },
      ],
    };
    const v = mkView({ pending: { to: "seat-0", question: q } });
    const { container } = render(<GameScreen view={v} names={new Map()} log={[]} submitted={null} error={null} onLeave={noop} onAnswer={onAnswer} />);
    // scoped to the prompt's own options — the opponent ring also renders a
    // "Deflector" chip (an unrelated button), so an unscoped role query
    // would match that instead of the option under test
    const pid = container.querySelector(".prompt .options button .pid") as HTMLElement;
    expect(pid.textContent).toContain("Deflector"); // seat-2's character
    expect(container.textContent).not.toMatch(/seat-\d/);
    fireEvent.click(pid);
    expect(onAnswer).toHaveBeenCalledWith("q4", "seat-2");
  });
});
