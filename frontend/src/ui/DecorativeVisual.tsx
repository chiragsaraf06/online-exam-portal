import { Component, lazy, Suspense, useEffect, useState, type ReactNode } from 'react';

const LoginVisual = lazy(() => import('./LoginVisual'));
const fallback = <div className="auth-visual-static" aria-hidden="true"><span /><span /><span /></div>;

class VisualBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? fallback : this.props.children; }
}

export function DecorativeVisual() {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    const media = window.matchMedia('(min-width: 821px) and (prefers-reduced-motion: no-preference)');
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    const check = () => {
      if (!media.matches || connection?.saveData) return setEnabled(false);
      try { const canvas = document.createElement('canvas'); setEnabled(Boolean(canvas.getContext('webgl2') || canvas.getContext('webgl'))); }
      catch { setEnabled(false); }
    };
    const idle = window.requestIdleCallback?.(check, { timeout: 1500 });
    const timeout = idle === undefined ? window.setTimeout(check, 500) : undefined;
    media.addEventListener('change', check);
    return () => { if (idle !== undefined) window.cancelIdleCallback(idle); if (timeout !== undefined) window.clearTimeout(timeout); media.removeEventListener('change', check); };
  }, []);
  return <div className="auth-visual" aria-hidden="true">{enabled ? <VisualBoundary><Suspense fallback={fallback}><LoginVisual /></Suspense></VisualBoundary> : fallback}</div>;
}
