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
  });

  it("attributes the resolving card from view.resolution", () => {
    const v = mkView({
      resolution: [{ card: mkCard(17, "attack", "club", 9), playedBy: "seat-0", targets: ["seat-2"] }],
    });
    render(<GameScreen view={v} names={new Map()} log={[]} submitted={null} error={null} onLeave={noop} onAnswer={noop} />);
    expect(screen.getByText(/Attack ♣9/)).toBeTruthy();
    expect(screen.getAllByText(/seat-2/).length).toBeGreaterThan(0);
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

  it("shows who is being waited for when the question is elsewhere", () => {
    const v = mkView({ pending: { to: "seat-2", question: null } });
    render(<GameScreen view={v} names={new Map()} log={[]} submitted={null} error={null} onLeave={noop} onAnswer={noop} />);
    expect(screen.getByText(/waiting for/)).toBeTruthy();
    expect(screen.getAllByText(/seat-2/).length).toBeGreaterThan(0);
  });

  it("game over shows the winners banner", () => {
    const v = mkView({ finished: true, winners: ["seat-0"] });
    render(<GameScreen view={v} names={new Map()} log={[]} submitted={null} error={null} onLeave={noop} onAnswer={noop} />);
    expect(screen.getByText(/Winners/)).toBeTruthy();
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
    const mk = (n: number) => ({
      player: `seat-${n}`,
      seat: n,
      character: { id: "warlord", maxHp: 4 },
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
    const v = mkView({ you: "seat-1", seats: [mk(0), mk(2), mk(1)] });
    const { container } = render(<GameScreen view={v} names={new Map()} log={[]} submitted={null} error={null} onLeave={noop} onAnswer={noop} />);
    const chips = [...container.querySelectorAll(".chip:not(.you)")];
    expect(chips.length).toBe(2);
    expect(chips[0]!.textContent).toContain("seat-2");
    expect(chips[1]!.textContent).toContain("seat-0");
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
});
