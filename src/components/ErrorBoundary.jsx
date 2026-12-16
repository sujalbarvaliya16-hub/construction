import { Component } from 'react';

// Without this, one error while drawing a page leaves the whole screen white.
export default class ErrorBoundary extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div className="empty">
        <h3>This page could not open</h3>
        <p>Take a screenshot of this message and send it to us.</p>
        <p className="small">{String(error?.message || error)}</p>
        <button
          className="btn"
          style={{ marginTop: 12 }}
          // Saved report filters are dropped too, in case one of them is the cause.
          onClick={() => { sessionStorage.clear(); window.location.reload(); }}
        >
          Reload
        </button>
      </div>
    );
  }
}
