import React from "react";

type State = { hasError: boolean; message?: string };
export default class ErrorBoundary extends React.Component<React.PropsWithChildren, State> {
  state: State = { hasError: false };
  static getDerivedStateFromError(error: unknown): State {
    return { hasError: true, message: error instanceof Error ? error.message : "Something went wrong." };
  }
  render() {
    if (!this.state.hasError) return this.props.children;
    return <main className="page-wrap container"><h1>AVIRA preview needs attention.</h1><p>{this.state.message}</p><button className="button button--outline" onClick={() => window.location.reload()}>Reload preview</button></main>;
  }
}
