import { QueryClient, QueryClientProvider, useMutation } from "@tanstack/react-query";
import {
  Activity,
  AlertTriangle,
  Bug,
  CheckCircle2,
  Clipboard,
  Clock3,
  Copy,
  CloudOff,
  HeartPulse,
  Loader2,
  PackageCheck,
  Play,
  Radar,
  Route,
  ServerCrash,
  Timer
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  createPostalRun,
  SCENARIO_DEFINITIONS,
  type FlowEvent,
  type IncidentHint,
  type Parcel,
  type RunResponse,
  type Scenario,
  type Severity,
  type StationSnapshot
} from "./domain";
import {
  API_BASE_URL,
  ApiClientError,
  getSemanticHealth,
  postAppHeartbeat,
  postHeartbeatDryRun,
  postDiagnostic,
  postRun,
  simulateApiUnreachable,
  type BoundaryFailureResult,
  type DiagnosticResult
} from "./api";
import { ErrorBoundary } from "./ErrorBoundary";

const queryClient = new QueryClient();
const APP_HEARTBEAT_INTERVAL_MS = 60_000;
const initialRun = createPostalRun("happy-path", {
  now: new Date("2026-05-28T10:00:00.000Z")
});

interface HistoryEntry {
  runId: string;
  scenario: Scenario;
  correlationId: string;
  apiStatus: number;
  generatedAt: string;
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ErrorBoundary>
        <PostalFlowDashboard />
      </ErrorBoundary>
    </QueryClientProvider>
  );
}

function PostalFlowDashboard() {
  const [currentRun, setCurrentRun] = useState<RunResponse>(initialRun);
  const [history, setHistory] = useState<HistoryEntry[]>(() => loadHistory());
  const [diagnosticResult, setDiagnosticResult] = useState<
    DiagnosticResult | BoundaryFailureResult | null
  >(null);
  const [diagnosticError, setDiagnosticError] = useState<string | null>(null);
  const [appHeartbeatResult, setAppHeartbeatResult] = useState<DiagnosticResult | null>(null);
  const [appHeartbeatError, setAppHeartbeatError] = useState<string | null>(null);
  const [appHeartbeatAt, setAppHeartbeatAt] = useState<string | null>(null);

  function showDiagnosticResult(result: DiagnosticResult | BoundaryFailureResult) {
    setDiagnosticResult(result);
    setDiagnosticError(null);
  }

  function showDiagnosticError(error: unknown) {
    setDiagnosticError(formatDiagnosticError(error));
    setDiagnosticResult(null);
  }

  function showAppHeartbeatResult(result: DiagnosticResult) {
    setAppHeartbeatResult(result);
    setAppHeartbeatError(null);
    setAppHeartbeatAt(new Date().toISOString());
  }

  function showAppHeartbeatError(error: unknown) {
    setAppHeartbeatError(formatDiagnosticError(error));
    setAppHeartbeatResult(null);
    setAppHeartbeatAt(new Date().toISOString());
  }

  const runMutation = useMutation({
    mutationFn: postRun,
    onSuccess: (run) => {
      setCurrentRun(run);
      setDiagnosticError(null);
      setHistory((existing) => persistHistory([toHistoryEntry(run), ...existing].slice(0, 6)));
    },
    onError: (error) => {
      setDiagnosticError(formatDiagnosticError(error));
    }
  });

  const diagnosticMutation = useMutation({
    mutationFn: ({ path, label }: { path: string; label: string }) => postDiagnostic(path, label),
    onSuccess: showDiagnosticResult,
    onError: showDiagnosticError
  });

  const semanticHealthMutation = useMutation({
    mutationFn: getSemanticHealth,
    onSuccess: showDiagnosticResult,
    onError: showDiagnosticError
  });

  const heartbeatDryRunMutation = useMutation({
    mutationFn: postHeartbeatDryRun,
    onSuccess: showDiagnosticResult,
    onError: showDiagnosticError
  });

  const appHeartbeatMutation = useMutation({
    mutationFn: postAppHeartbeat,
    onSuccess: showAppHeartbeatResult,
    onError: showAppHeartbeatError
  });

  const apiUnreachableMutation = useMutation({
    mutationFn: simulateApiUnreachable,
    onSuccess: showDiagnosticResult,
    onError: showDiagnosticError
  });

  useEffect(() => {
    let active = true;

    const timer = window.setInterval(() => {
      void postAppHeartbeat()
        .then((result) => {
          if (active) {
            showAppHeartbeatResult(result);
          }
        })
        .catch((error: unknown) => {
          if (active) {
            showAppHeartbeatError(error);
          }
        });
    }, APP_HEARTBEAT_INTERVAL_MS);

    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  const activeScenario = useMemo(
    () => SCENARIO_DEFINITIONS.find((definition) => definition.scenario === currentRun.scenario),
    [currentRun.scenario]
  );

  return (
    <main className="app-shell">
      <header className="topbar">
        <div>
          <div className="eyebrow">Synthetic parcel center</div>
          <h1>Postal Flow Canary</h1>
        </div>
        <div className="topbar-meta">
          <span className={`http-pill ${statusClass(currentRun.apiStatus)}`}>
            HTTP {currentRun.apiStatus}
          </span>
          <span>{currentRun.scenario}</span>
          <span>{API_BASE_URL}</span>
        </div>
      </header>

      <section className="control-band">
        <div className="panel-heading">
          <Activity size={18} />
          <h2>Scenario control</h2>
        </div>
        <div className="scenario-grid">
          {SCENARIO_DEFINITIONS.map((definition) => (
            <button
              className={`scenario-button ${severityClass(definition.severity)} ${
                definition.scenario === currentRun.scenario ? "active" : ""
              }`}
              key={definition.scenario}
              type="button"
              onClick={() => runMutation.mutate(definition.scenario)}
              disabled={runMutation.isPending}
            >
              {runMutation.isPending && runMutation.variables === definition.scenario ? (
                <Loader2 className="spin" size={16} />
              ) : (
                <Play size={16} />
              )}
              <span>{definition.label}</span>
              <small>{definition.expectedStatus}</small>
            </button>
          ))}
        </div>
      </section>

      <section className="summary-band">
        <Metric icon={<PackageCheck size={18} />} label="Parcels" value={currentRun.metrics.totalParcels} />
        <Metric icon={<CheckCircle2 size={18} />} label="Dispatched" value={currentRun.metrics.dispatched} />
        <Metric icon={<AlertTriangle size={18} />} label="Held" value={currentRun.metrics.held} />
        <Metric icon={<ServerCrash size={18} />} label="Failed" value={currentRun.metrics.failed} />
        <Metric icon={<Timer size={18} />} label="Duration" value={`${currentRun.metrics.durationMs} ms`} />
      </section>

      <section className="station-strip" aria-label="Station status">
        {currentRun.stations.map((station) => (
          <StationCell key={station.station} station={station} />
        ))}
      </section>

      <div className="main-grid">
        <section className="panel wide-panel">
          <div className="panel-heading">
            <Route size={18} />
            <h2>Parcel flow</h2>
            <code>{currentRun.correlationId}</code>
            <CopyButton value={currentRun.correlationId} label="Copy correlation ID" />
          </div>
          <ParcelTable parcels={currentRun.parcels} />
        </section>

        <aside className="panel incident-panel">
          <div className="panel-heading">
            <Radar size={18} />
            <h2>Incident hint</h2>
          </div>
          <IncidentView incidents={currentRun.incidents} activeScenario={activeScenario?.label ?? "Happy path"} />
        </aside>

        <section className="panel wide-panel">
          <div className="panel-heading">
            <Clipboard size={18} />
            <h2>Event log</h2>
            <span>{currentRun.events.length} events</span>
          </div>
          <EventLog events={currentRun.events} />
        </section>

        <aside className="panel diagnostics-panel">
          <div className="panel-heading">
            <CloudOff size={18} />
            <h2>Boundary failures</h2>
          </div>
          <p className="panel-note">
            API, browser, upstream, heartbeat, and runtime failure surfaces.
          </p>
          <div className="monitoring-block">
            <div className="panel-heading compact">
              <HeartPulse size={18} />
              <h3>Monitoring</h3>
              <span>{APP_HEARTBEAT_INTERVAL_MS / 1000}s pulse</span>
            </div>
            <code>{API_BASE_URL}</code>
            <div className="diagnostic-grid monitoring-actions">
              <DiagnosticButton
                icon={<CheckCircle2 size={16} />}
                label="Semantic health"
                busy={semanticHealthMutation.isPending}
                onClick={() => semanticHealthMutation.mutate()}
              />
              <DiagnosticButton
                icon={<HeartPulse size={16} />}
                label="Heartbeat dry run"
                busy={heartbeatDryRunMutation.isPending}
                onClick={() => heartbeatDryRunMutation.mutate()}
              />
              <DiagnosticButton
                icon={<HeartPulse size={16} />}
                label="App heartbeat now"
                busy={appHeartbeatMutation.isPending}
                onClick={() => appHeartbeatMutation.mutate()}
              />
            </div>
            <MonitoringPulseView
              result={appHeartbeatResult}
              error={appHeartbeatError}
              lastSentAt={appHeartbeatAt}
            />
          </div>
          <div className="diagnostic-grid">
            <DiagnosticButton
              icon={<CloudOff size={16} />}
              label="API unreachable"
              busy={apiUnreachableMutation.isPending}
              onClick={() => apiUnreachableMutation.mutate()}
            />
            <DiagnosticButton
              icon={<ServerCrash size={16} />}
              label="Backend exception"
              busy={diagnosticMutation.isPending}
              onClick={() =>
                diagnosticMutation.mutate({
                  path: "/api/diagnostics/backend-error",
                  label: "Backend exception"
                })
              }
            />
            <DiagnosticButton
              icon={<Clock3 size={16} />}
              label="Slow API"
              busy={diagnosticMutation.isPending}
              onClick={() =>
                diagnosticMutation.mutate({
                  path: "/api/diagnostics/slow-response",
                  label: "Slow API"
                })
              }
            />
            <DiagnosticButton
              icon={<Clipboard size={16} />}
              label="Bad JSON"
              busy={diagnosticMutation.isPending}
              onClick={() =>
                diagnosticMutation.mutate({
                  path: "/api/diagnostics/bad-json",
                  label: "Bad JSON"
                })
              }
            />
            <DiagnosticButton
              icon={<ServerCrash size={16} />}
              label="Upstream 502"
              busy={diagnosticMutation.isPending}
              onClick={() =>
                diagnosticMutation.mutate({
                  path: "/api/diagnostics/upstream-unavailable",
                  label: "Upstream 502"
                })
              }
            />
            <DiagnosticButton
              icon={<Clock3 size={16} />}
              label="Upstream 504"
              busy={diagnosticMutation.isPending}
              onClick={() =>
                diagnosticMutation.mutate({
                  path: "/api/diagnostics/upstream-timeout",
                  label: "Upstream 504"
                })
              }
            />
            <DiagnosticButton
              icon={<HeartPulse size={16} />}
              label="Heartbeat diagnostic ok"
              busy={diagnosticMutation.isPending}
              onClick={() =>
                diagnosticMutation.mutate({
                  path: "/api/diagnostics/heartbeat-ok",
                  label: "Heartbeat diagnostic ok"
                })
              }
            />
            <DiagnosticButton
              icon={<HeartPulse size={16} />}
              label="Heartbeat diagnostic fail"
              busy={diagnosticMutation.isPending}
              onClick={() =>
                diagnosticMutation.mutate({
                  path: "/api/diagnostics/heartbeat-fail",
                  label: "Heartbeat diagnostic fail"
                })
              }
            />
            <OperatorCrashButton />
          </div>
          <DiagnosticResultView result={diagnosticResult} error={diagnosticError} />
          <HistoryList entries={history} />
        </aside>
      </div>
    </main>
  );
}

function Metric({ icon, label, value }: { icon: React.ReactNode; label: string; value: string | number }) {
  return (
    <div className="metric">
      {icon}
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function StationCell({ station }: { station: StationSnapshot }) {
  return (
    <div className={`station-cell ${station.state}`}>
      <span className={`status-dot ${station.state}`} />
      <strong>{station.label}</strong>
      <small>{station.durationMs} ms</small>
      <p>{station.message}</p>
    </div>
  );
}

function ParcelTable({ parcels }: { parcels: Parcel[] }) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Tracking</th>
            <th>Product</th>
            <th>Direction</th>
            <th>Weight</th>
            <th>Status</th>
            <th>Station</th>
            <th>Lane</th>
          </tr>
        </thead>
        <tbody>
          {parcels.map((parcel) => (
            <tr key={parcel.trackingId} className={parcel.issue ? "row-warning" : undefined}>
              <td>
                <span className="inline-code">{parcel.trackingId}</span>
                <CopyButton value={parcel.trackingId} label={`Copy ${parcel.trackingId}`} />
              </td>
              <td>{parcel.product}</td>
              <td>{parcel.direction}</td>
              <td>{parcel.declaredWeightGrams} g</td>
              <td>{parcel.status}</td>
              <td>{parcel.currentStation}</td>
              <td>{parcel.lane}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function IncidentView({
  incidents,
  activeScenario
}: {
  incidents: IncidentHint[];
  activeScenario: string;
}) {
  if (incidents.length === 0) {
    return (
      <div className="empty-state">
        <CheckCircle2 size={20} />
        <strong>{activeScenario}</strong>
        <span>No active incident</span>
      </div>
    );
  }

  return (
    <div className="incident-list">
      {incidents.map((incident) => (
        <article className={`incident ${severityClass(incident.severity)}`} key={incident.incidentId}>
          <span className={`status-dot ${severityClass(incident.severity)}`} />
          <h3>{incident.title}</h3>
          <p>{incident.summary}</p>
          <code>{incident.reproducePath}</code>
          <div className="chip-row">
            <span>{incident.station}</span>
            <span>{incident.affectedTrackingIds.length} parcels</span>
          </div>
        </article>
      ))}
    </div>
  );
}

function EventLog({ events }: { events: FlowEvent[] }) {
  return (
    <div className="event-log">
      {events.map((event) => (
        <div className={`event-row ${severityClass(event.severity)}`} key={event.eventId}>
          <span>{new Date(event.timestamp).toLocaleTimeString()}</span>
          <strong>{event.station}</strong>
          <code>{event.eventType}</code>
          <p>{event.message}</p>
        </div>
      ))}
    </div>
  );
}

function DiagnosticButton({
  icon,
  label,
  busy,
  onClick
}: {
  icon: React.ReactNode;
  label: string;
  busy: boolean;
  onClick: () => void;
}) {
  return (
    <button className="button secondary" type="button" disabled={busy} onClick={onClick}>
      {busy ? <Loader2 className="spin" size={16} /> : icon}
      {label}
    </button>
  );
}

function OperatorCrashButton() {
  const [armed, setArmed] = useState(false);

  if (armed) {
    throw new Error("[demo failure] operator UI crashed");
  }

  return (
    <button className="button danger" type="button" onClick={() => setArmed(true)}>
      <Bug size={16} />
      UI crash
    </button>
  );
}

function DiagnosticResultView({
  result,
  error
}: {
  result: DiagnosticResult | BoundaryFailureResult | null;
  error: string | null;
}) {
  if (error) {
    return (
      <div className="diagnostic-result failed">
        <strong>Diagnostic error</strong>
        <p>{error}</p>
      </div>
    );
  }

  if (!result) {
    return (
      <div className="diagnostic-result">
        <strong>Ready</strong>
        <p>No diagnostic result yet.</p>
      </div>
    );
  }

  const detailRows = diagnosticDetailRows(result.payload);

  return (
    <div className={`diagnostic-result ${result.ok ? "ok" : "failed"}`}>
      <strong>{result.label}</strong>
      <p>
        HTTP {result.status ?? "n/a"} in {result.elapsedMs} ms
      </p>
      <span>{result.message}</span>
      {"targetUrl" in result && result.targetUrl ? <code>{result.targetUrl}</code> : null}
      {detailRows.length > 0 ? <DiagnosticDetailRows rows={detailRows} /> : null}
    </div>
  );
}

function MonitoringPulseView({
  result,
  error,
  lastSentAt
}: {
  result: DiagnosticResult | null;
  error: string | null;
  lastSentAt: string | null;
}) {
  if (error) {
    return (
      <div className="monitoring-status failed">
        <strong>App heartbeat failed</strong>
        <span>{error}</span>
        {lastSentAt ? <small>{new Date(lastSentAt).toLocaleTimeString()}</small> : null}
      </div>
    );
  }

  if (!result) {
    return (
      <div className="monitoring-status">
        <strong>60s pulse idle</strong>
        <span>Waiting for the next app heartbeat.</span>
      </div>
    );
  }

  const detailRows = diagnosticDetailRows(result.payload);

  return (
    <div className={`monitoring-status ${result.ok ? "ok" : "failed"}`}>
      <strong>{result.message}</strong>
      <span>
        HTTP {result.status ?? "n/a"} in {result.elapsedMs} ms
      </span>
      {lastSentAt ? <small>{new Date(lastSentAt).toLocaleTimeString()}</small> : null}
      {detailRows.length > 0 ? <DiagnosticDetailRows rows={detailRows} /> : null}
    </div>
  );
}

function DiagnosticDetailRows({ rows }: { rows: Array<{ label: string; value: string }> }) {
  return (
    <dl className="diagnostic-details">
      {rows.map((row) => (
        <div key={row.label}>
          <dt>{row.label}</dt>
          <dd>{row.value}</dd>
        </div>
      ))}
    </dl>
  );
}

function HistoryList({ entries }: { entries: HistoryEntry[] }) {
  if (entries.length === 0) {
    return null;
  }

  return (
    <div className="history">
      <h3>Session history</h3>
      {entries.map((entry) => (
        <div className="history-row" key={entry.runId}>
          <span className={`http-pill ${statusClass(entry.apiStatus)}`}>{entry.apiStatus}</span>
          <strong>{entry.scenario}</strong>
          <small>{entry.correlationId}</small>
        </div>
      ))}
    </div>
  );
}

function CopyButton({ value, label }: { value: string; label: string }) {
  return (
    <button
      className="icon-button"
      type="button"
      aria-label={label}
      title={label}
      onClick={() => void navigator.clipboard?.writeText(value)}
    >
      <Copy size={14} />
    </button>
  );
}

function toHistoryEntry(run: RunResponse): HistoryEntry {
  return {
    runId: run.runId,
    scenario: run.scenario,
    correlationId: run.correlationId,
    apiStatus: run.apiStatus,
    generatedAt: run.generatedAt
  };
}

function loadHistory(): HistoryEntry[] {
  try {
    const raw = window.localStorage.getItem("postal-flow-canary-history");
    return raw ? (JSON.parse(raw) as HistoryEntry[]) : [];
  } catch {
    return [];
  }
}

function persistHistory(entries: HistoryEntry[]): HistoryEntry[] {
  window.localStorage.setItem("postal-flow-canary-history", JSON.stringify(entries));
  return entries;
}

function severityClass(severity: Severity): string {
  if (severity === "error") {
    return "failed";
  }

  if (severity === "warning") {
    return "degraded";
  }

  return "ok";
}

function statusClass(status: number): string {
  if (status >= 500) {
    return "failed";
  }

  if (status >= 400) {
    return "degraded";
  }

  return "ok";
}

function diagnosticDetailRows(payload: unknown): Array<{ label: string; value: string }> {
  const root = asRecord(payload);
  if (!root) {
    return [];
  }

  const semantic = asRecord(root.semantic);
  const rows: Array<{ label: string; value: string }> = [];
  const push = (label: string, value: unknown) => {
    const display = displayValue(value);
    if (display) {
      rows.push({ label, value: display });
    }
  };

  push("Correlation", root.correlationId ?? semantic?.correlationId);
  push("Semantic HTTP", semantic?.apiStatus ?? root.apiStatus);
  push("Heartbeat", root.heartbeatSent);
  push("Heartbeat target", root.heartbeatTarget);
  push("Configured", root.heartbeatConfigured ?? root.configured);
  push("Log sent", root.logSent);
  push("Heartbeat error", root.heartbeatError);
  push("Log error", root.logError);

  return rows;
}

function displayValue(value: unknown): string | null {
  if (value === undefined || value === null || value === "") {
    return null;
  }

  if (typeof value === "boolean") {
    return value ? "yes" : "no";
  }

  if (typeof value === "number" || typeof value === "string") {
    return String(value);
  }

  return null;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function formatDiagnosticError(error: unknown): string {
  if (error instanceof ApiClientError && error.payload) {
    return `${error.message}: ${JSON.stringify(error.payload)}`;
  }

  if (error instanceof Error) {
    return error.message;
  }

  return "Diagnostic failed";
}

export default App;
