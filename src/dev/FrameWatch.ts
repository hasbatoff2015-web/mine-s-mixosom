/**
 * Observe the game's own rAF handle. Only a completed Game.frame schedules
 * its successor. A separate rAF heartbeat could keep ticking after a crash.
 */
export function watchGameFrames(handle: () => number, lifecycle: () => string): () => void {
  const panel = document.createElement('pre');
  panel.id = 'dev-frame-watch';
  panel.hidden = true;
  panel.style.cssText = [
    'position:fixed', 'top:calc(env(safe-area-inset-top,0px) + 48px)', 'left:50%',
    'transform:translateX(-50%)', 'z-index:2147483647', 'pointer-events:none',
    'width:min(84vw,680px)', 'max-height:70vh', 'overflow:hidden', 'margin:0',
    'background:#280810e8', 'color:#fff', 'padding:6px', 'font:11px/1.2 monospace',
    'white-space:pre-wrap', 'overflow-wrap:anywhere', 'user-select:none',
  ].join(';');
  document.body.append(panel);

  let lastHandle = handle();
  let changedAt = performance.now();
  let lastError = '';

  function check(): void {
    if (document.hidden) return;
    const now = performance.now();
    const current = handle();
    if (current !== lastHandle) {
      changedAt = now;
      lastHandle = current;
    }
    const age = Math.floor((now - changedAt) / 1000);
    const stalled = age >= 2;
    panel.hidden = !stalled && !lastError;
    if (panel.hidden) return;
    const status = stalled ? `НЕТ КАДРОВ ≥ ${age} с` : `Game.frame #${current}`;
    const text = `DEV · ${status} · ${lifecycle()}\n${lastError}`;
    if (panel.textContent !== text) panel.textContent = text;
  }

  function report(message: string, error: unknown): void {
    // Safari stacks can omit the exception message and start with function@URL.
    const stack = error instanceof Error ? error.stack : undefined;
    lastError = stack?.startsWith(message) ? stack : [message, stack].filter(Boolean).join('\n');
    lastError = lastError.replaceAll(location.origin, '');
    check();
  }

  function onError(event: ErrorEvent): void {
    const source = event.filename ? ` @ ${event.filename}:${event.lineno}:${event.colno}` : '';
    report(event.message + source, event.error);
  }

  function onRejection(event: PromiseRejectionEvent): void {
    report(`Unhandled rejection: ${String(event.reason)}`, event.reason);
  }

  function onVisibility(): void {
    changedAt = performance.now();
    check();
  }

  window.addEventListener('error', onError);
  window.addEventListener('unhandledrejection', onRejection);
  document.addEventListener('visibilitychange', onVisibility);
  const timer = window.setInterval(check, 500);
  return () => {
    window.clearInterval(timer);
    window.removeEventListener('error', onError);
    window.removeEventListener('unhandledrejection', onRejection);
    document.removeEventListener('visibilitychange', onVisibility);
    panel.remove();
  };
}
