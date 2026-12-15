import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { App } from "../App";

// Full-app smoke test against the in-browser preview server. Runs with `npm run test:demo`.
describe.runIf(import.meta.env.VITE_DEMO)("whole app (preview build)", () => {
  it("logs in with the demo account, opens a board and a card", async () => {
    window.history.replaceState(null, "", "/#/login");
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: /demo/i }));
    expect(await screen.findByText("Product launch", {}, { timeout: 3000 })).toBeInTheDocument();
    await userEvent.click(screen.getByText("Product launch"));
    expect(await screen.findByText("Real-time card sync with Socket.IO", {}, { timeout: 3000 })).toBeInTheDocument();
    expect(screen.getAllByText("In progress").length).toBeGreaterThan(0);
    await userEvent.click(screen.getByText("Invite link with expiry"));
    const dialog = await screen.findByRole("dialog");
    expect(await within(dialog).findByText("Tokens should be random, not the board id.", {}, { timeout: 3000 })).toBeInTheDocument();
  }, 15000);
});
