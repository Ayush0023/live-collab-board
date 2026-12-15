import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { CardView } from "../features/board/CardItem";
import { AuthPage } from "../features/auth/AuthPage";
import { card } from "./factory";

describe("CardView", () => {
  it("shows title, labels, comment count and who is viewing", async () => {
    const onOpen = vi.fn();
    render(
      <CardView
        card={card({ title: "Ship v1", labelIds: ["l"], commentCount: 3, assigneeIds: ["u1"] })}
        labels={{ l: { id: "l", boardId: "b", name: "Urgent", color: "#f87171" } }}
        members={{ u1: { id: "u1", name: "Neha Gupta", username: "neha", avatarColor: "#38bdf8", role: "MEMBER", joinedAt: "" } }}
        watchers={[{ id: "u2", name: "Aarav Mehta", username: "aarav", avatarColor: "#a78bfa", cardId: "c1" }]}
        onOpen={onOpen}
      />,
    );
    expect(screen.getByText("Ship v1")).toBeInTheDocument();
    expect(screen.getByText("Urgent")).toBeInTheDocument();
    expect(screen.getByText("3")).toBeInTheDocument();
    expect(screen.getByText(/Aarav viewing/)).toBeInTheDocument();
    await userEvent.click(screen.getByTestId("card"));
    expect(onOpen).toHaveBeenCalledWith("c1");
  });
});

describe("AuthPage", () => {
  it("shows sign-up errors before calling the server", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    render(<MemoryRouter><AuthPage mode="register" /></MemoryRouter>);
    await userEvent.click(screen.getByRole("button", { name: /create account/i }));
    expect(await screen.findByText("Name is required")).toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
