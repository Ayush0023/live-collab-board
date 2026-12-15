import { describe, expect, it } from "vitest";
import { moveInColumns, neighbours, positionBetween, cardsInList } from "../lib/order";
import { matches, emptyFilters, isFiltering } from "../lib/filters";
import { dueState, fromDateInput, toDateInput, timeAgo } from "../lib/dates";
import { passwordScore, validateRegister } from "../features/auth/AuthPage";
import { card } from "./factory";


describe("ordering", () => {
  it("puts a card between, before and after its neighbours", () => {
    expect(positionBetween(null, null)).toBe(1024);
    expect(positionBetween(1024, 2048)).toBe(1536);
    expect(positionBetween(null, 1024)).toBe(512);
    expect(positionBetween(2048, null)).toBe(3072);
  });
  it("sorts cards of a list by position", () => {
    const cards = { a: card({ id: "a", position: 3 }), b: card({ id: "b", position: 1 }), c: card({ id: "c", listId: "l2" }) };
    expect(cardsInList(cards, "l1").map((c) => c.id)).toEqual(["b", "a"]);
  });
  it("moves ids between columns and finds neighbours", () => {
    const cols = moveInColumns({ todo: ["a", "b"], done: ["c"] }, "a", "done", 1);
    expect(cols).toEqual({ todo: ["b"], done: ["c", "a"] });
    expect(neighbours(cols.done, "a")).toEqual({ prevId: "c", nextId: null });
    expect(neighbours(["x", "y", "z"], "y")).toEqual({ prevId: "x", nextId: "z" });
  });
});

describe("filters", () => {
  const now = new Date("2026-12-15T10:00:00");
  it("matches text in title or description", () => {
    expect(matches(card(), { ...emptyFilters, q: "LOGIN" }, now)).toBe(true);
    expect(matches(card({ description: "socket reconnect" }), { ...emptyFilters, q: "socket" }, now)).toBe(true);
    expect(matches(card(), { ...emptyFilters, q: "payment" }, now)).toBe(false);
  });
  it("filters by label, assignee and due date", () => {
    const c = card({ labelIds: ["bug"], assigneeIds: ["neha"], dueDate: "2026-12-10T12:00:00Z" });
    expect(matches(c, { ...emptyFilters, labelIds: ["bug"] }, now)).toBe(true);
    expect(matches(c, { ...emptyFilters, labelIds: ["design"] }, now)).toBe(false);
    expect(matches(c, { ...emptyFilters, assigneeIds: ["neha"] }, now)).toBe(true);
    expect(matches(c, { ...emptyFilters, due: "overdue" }, now)).toBe(true);
    expect(matches(c, { ...emptyFilters, due: "none" }, now)).toBe(false);
    expect(isFiltering(emptyFilters)).toBe(false);
  });
});

describe("dates", () => {
  const now = new Date("2026-12-15T10:00:00");
  it("labels due dates", () => {
    expect(dueState(null, false, now)).toBeNull();
    expect(dueState("2026-12-14T10:00:00", false, now)).toBe("overdue");
    expect(dueState("2026-12-15T20:00:00", false, now)).toBe("today");
    expect(dueState("2026-12-16T20:00:00", false, now)).toBe("soon");
    expect(dueState("2026-12-30T20:00:00", false, now)).toBe("later");
    expect(dueState("2026-12-14T10:00:00", true, now)).toBe("done");
  });
  it("round-trips the date input", () => {
    expect(toDateInput(fromDateInput("2026-12-20"))).toBe("2026-12-20");
    expect(fromDateInput("")).toBeNull();
  });
  it("shows relative time", () => {
    const t = Date.parse("2026-12-15T10:00:00Z");
    expect(timeAgo("2026-12-15T09:59:50Z", t)).toBe("just now");
    expect(timeAgo("2026-12-15T09:30:00Z", t)).toBe("30m ago");
    expect(timeAgo("2026-12-15T07:00:00Z", t)).toBe("3h ago");
  });
});

describe("sign-up checks", () => {
  it("validates the form", () => {
    expect(validateRegister({ name: "", username: "a", email: "x", password: "short" })).toEqual({
      name: "Name is required", username: "3-20 letters, numbers or _", email: "Enter a valid email", password: "At least 8 characters",
    });
    expect(validateRegister({ name: "R", username: "r_dev", email: "r@example.com", password: "abcdefgh" }).password).toBe("Use letters and numbers");
    expect(validateRegister({ name: "R", username: "r_dev", email: "r@example.com", password: "abc12345" })).toEqual({});
  });
  it("scores password strength", () => {
    expect(passwordScore("abc")).toBe(0);
    expect(passwordScore("abc12345")).toBe(2);
    expect(passwordScore("abc12345XYZ!@")).toBe(4);
  });
});
