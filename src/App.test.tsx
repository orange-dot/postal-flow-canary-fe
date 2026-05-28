import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "./App";

describe("Postal Flow Canary dashboard", () => {
  const originalFetch = globalThis.fetch;
  const originalConsoleError = console.error;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    console.error = originalConsoleError;
    vi.restoreAllMocks();
  });

  it("renders the operator dashboard and documented scenario controls", () => {
    render(<App />);

    expect(screen.getByRole("heading", { name: "Postal Flow Canary" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Happy path/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /X-ray timeout/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Parcel flow" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Boundary failures" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /API unreachable/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Upstream 502/i })).toBeInTheDocument();
  });

  it("shows the frontend API unreachable simulation result", async () => {
    globalThis.fetch = vi.fn().mockRejectedValue(new TypeError("Failed to fetch")) as typeof fetch;
    console.error = vi.fn();

    render(<App />);

    fireEvent.click(screen.getByRole("button", { name: /API unreachable/i }));

    expect(
      await screen.findByText("[demo failure] browser could not reach the API boundary")
    ).toBeInTheDocument();
    expect(screen.getByText("http://127.0.0.1:9/api/runs?scenario=happy-path")).toBeInTheDocument();
  });
});
