import type { RunResponse, Scenario } from "./domain";

export interface DiagnosticResult {
  label: string;
  ok: boolean;
  status?: number;
  elapsedMs: number;
  message: string;
  payload?: unknown;
}

export type BoundaryFailureKind =
  | "network-error"
  | "http-boundary"
  | "malformed-response"
  | "runtime-crash";

export interface BoundaryFailureResult extends DiagnosticResult {
  kind: BoundaryFailureKind;
  timestamp: string;
  targetUrl?: string;
}

export class ApiClientError extends Error {
  status?: number;
  payload?: unknown;

  constructor(message: string, options: { status?: number; payload?: unknown } = {}) {
    super(message);
    this.name = "ApiClientError";
    this.status = options.status;
    this.payload = options.payload;
  }
}

export const API_BASE_URL = (
  import.meta.env.VITE_POSTAL_API_BASE_URL ?? "http://127.0.0.1:8787"
).replace(/\/$/, "");

export async function postRun(scenario: Scenario): Promise<RunResponse> {
  const response = await fetch(`${API_BASE_URL}/api/runs?scenario=${scenario}`, {
    method: "POST",
    headers: {
      Accept: "application/json"
    }
  });
  const payload = await parseJson(response);

  if (isRunResponse(payload)) {
    return payload;
  }

  throw new ApiClientError("Run response did not match the Postal Flow contract", {
    status: response.status,
    payload
  });
}

export async function postDiagnostic(path: string, label: string): Promise<DiagnosticResult> {
  return requestDiagnostic("POST", path, label);
}

export async function getSemanticHealth(): Promise<DiagnosticResult> {
  return requestDiagnostic("GET", "/health/semantic", "Semantic health");
}

export async function postHeartbeatDryRun(): Promise<DiagnosticResult> {
  return requestDiagnostic(
    "POST",
    "/api/monitoring/heartbeat/dry-run",
    "Heartbeat dry run"
  );
}

export async function postAppHeartbeat(): Promise<DiagnosticResult> {
  return requestDiagnostic("POST", "/api/monitoring/app-heartbeat", "App heartbeat");
}

async function requestDiagnostic(
  method: "GET" | "POST",
  path: string,
  label: string
): Promise<DiagnosticResult> {
  const startedAt = performance.now();
  const response = await fetch(`${API_BASE_URL}${path}`, {
    method,
    headers: {
      Accept: "application/json"
    }
  });
  const text = await response.text();
  const elapsedMs = Math.round(performance.now() - startedAt);

  let payload: unknown = undefined;
  if (text.length > 0) {
    try {
      payload = JSON.parse(text);
    } catch (error) {
      throw new ApiClientError("Diagnostic returned malformed JSON", {
        status: response.status,
        payload: {
          label,
          elapsedMs,
          text,
          parserMessage: error instanceof Error ? error.message : "unknown parser error"
        }
      });
    }
  }

  return {
    label,
    ok: response.ok,
    status: response.status,
    elapsedMs,
    message: diagnosticMessage(payload, response.ok),
    payload
  };
}

export async function simulateApiUnreachable(): Promise<BoundaryFailureResult> {
  const startedAt = performance.now();
  const timestamp = new Date().toISOString();
  const targetUrl = "http://127.0.0.1:9/api/runs?scenario=happy-path";
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 1200);

  try {
    const response = await fetch(targetUrl, {
      method: "POST",
      headers: {
        Accept: "application/json"
      },
      signal: controller.signal
    });

    return {
      label: "API unreachable",
      kind: "network-error",
      ok: false,
      status: response.status,
      elapsedMs: Math.round(performance.now() - startedAt),
      timestamp,
      targetUrl,
      message: `[demo failure] expected unreachable API target returned HTTP ${response.status}`
    };
  } catch (error) {
    const elapsedMs = Math.round(performance.now() - startedAt);
    const detail = error instanceof Error ? error.message : "network request failed";
    const result: BoundaryFailureResult = {
      label: "API unreachable",
      kind: "network-error",
      ok: false,
      elapsedMs,
      timestamp,
      targetUrl,
      message: "[demo failure] browser could not reach the API boundary",
      payload: {
        detail
      }
    };

    console.error(
      JSON.stringify({
        timestamp,
        service: "postal-flow-canary-web",
        event: "api_unreachable",
        severity: "error",
        demoFailure: true,
        targetUrl,
        elapsedMs,
        message: result.message,
        detail
      })
    );

    return result;
  } finally {
    window.clearTimeout(timeout);
  }
}

function parseJson(response: Response): Promise<unknown> {
  return response.json().catch((error) => {
    throw new ApiClientError("API returned malformed JSON", {
      status: response.status,
      payload: error instanceof Error ? error.message : "unknown parser error"
    });
  });
}

function isRunResponse(payload: unknown): payload is RunResponse {
  if (!payload || typeof payload !== "object") {
    return false;
  }

  const candidate = payload as Partial<RunResponse>;
  return (
    typeof candidate.runId === "string" &&
    typeof candidate.correlationId === "string" &&
    Array.isArray(candidate.parcels) &&
    Array.isArray(candidate.events) &&
    Array.isArray(candidate.stations)
  );
}

function diagnosticMessage(payload: unknown, ok: boolean): string {
  if (payload && typeof payload === "object" && "message" in payload) {
    return String((payload as { message: unknown }).message);
  }

  if (payload && typeof payload === "object" && "error" in payload) {
    const error = (payload as { error: { message?: unknown } }).error;
    return String(error.message ?? "Diagnostic returned an error");
  }

  return ok ? "Diagnostic completed" : "Diagnostic failed";
}
