import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "./App";

describe("Postal Flow Canary dashboard", () => {
  const originalFetch = globalThis.fetch;
  const originalConsoleError = console.error;

  afterEach(() => {
    vi.useRealTimers();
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
    expect(screen.getByRole("heading", { name: "Monitoring" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Semantic health/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Heartbeat dry run/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /App heartbeat now/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /API unreachable/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Upstream 502/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Heartbeat diagnostic ok/i })).toBeInTheDocument();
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

  it("runs semantic health from the monitoring panel", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          message: "semantic happy-path flow completed",
          status: "ok",
          apiStatus: 200,
          correlationId: "corr_semantic_test"
        }),
        {
          status: 200,
          headers: {
            "Content-Type": "application/json"
          }
        }
      )
    ) as typeof fetch;

    render(<App />);

    fireEvent.click(screen.getByRole("button", { name: /Semantic health/i }));

    expect(await screen.findByText("semantic happy-path flow completed")).toBeInTheDocument();
    expect(screen.getByText("corr_semantic_test")).toBeInTheDocument();
    expect(globalThis.fetch).toHaveBeenCalledWith(
      "http://127.0.0.1:8787/health/semantic",
      expect.objectContaining({ method: "GET" })
    );
  });

  it("sends the backend-owned app heartbeat on demand", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          message: "monitoring app heartbeat sent",
          heartbeatConfigured: true,
          heartbeatSent: true,
          heartbeatTarget: "ok",
          intervalSeconds: 60,
          semantic: {
            apiStatus: 200,
            correlationId: "corr_app_heartbeat_test"
          }
        }),
        {
          status: 200,
          headers: {
            "Content-Type": "application/json"
          }
        }
      )
    ) as typeof fetch;

    render(<App />);

    fireEvent.click(screen.getByRole("button", { name: /App heartbeat now/i }));

    expect(await screen.findByText("monitoring app heartbeat sent")).toBeInTheDocument();
    expect(screen.getByText("corr_app_heartbeat_test")).toBeInTheDocument();
    expect(globalThis.fetch).toHaveBeenCalledWith(
      "http://127.0.0.1:8787/api/monitoring/app-heartbeat",
      expect.objectContaining({ method: "POST" })
    );
  });

  it("schedules the app heartbeat every 60 seconds", async () => {
    vi.useFakeTimers();
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          message: "monitoring app heartbeat sent",
          heartbeatConfigured: true,
          heartbeatSent: true,
          heartbeatTarget: "ok",
          semantic: {
            apiStatus: 200,
            correlationId: "corr_interval_heartbeat_test"
          }
        }),
        {
          status: 200,
          headers: {
            "Content-Type": "application/json"
          }
        }
      )
    ) as typeof fetch;

    render(<App />);

    await act(async () => {
      vi.advanceTimersByTime(60_000);
    });

    expect(globalThis.fetch).toHaveBeenCalledWith(
      "http://127.0.0.1:8787/api/monitoring/app-heartbeat",
      expect.objectContaining({ method: "POST" })
    );
  });
});
