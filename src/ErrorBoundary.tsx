import { Component, type ErrorInfo, type ReactNode } from "react";
import { RotateCcw } from "lucide-react";

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    message: ""
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message
    };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    console.error(
      JSON.stringify({
        timestamp: new Date().toISOString(),
        service: "postal-flow-canary-web",
        event: "operator_ui_crash",
        severity: "error",
        demoFailure: true,
        message: error.message,
        componentStack: errorInfo.componentStack
      })
    );
  }

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <main className="crash-shell">
          <section className="crash-panel">
            <div className="panel-heading">
              <span className="status-dot failed" />
              <h1>Operator UI crashed</h1>
            </div>
            <p>{this.state.message}</p>
            <button
              className="button primary"
              type="button"
              onClick={() => this.setState({ hasError: false, message: "" })}
            >
              <RotateCcw size={16} />
              Reset UI
            </button>
          </section>
        </main>
      );
    }

    return this.props.children;
  }
}
