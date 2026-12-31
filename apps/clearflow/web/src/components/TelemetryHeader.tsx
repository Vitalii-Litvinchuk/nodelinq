export type AppViewKind = 'orders' | 'reports';

export interface TelemetryHeaderProps {
  readonly activeView: AppViewKind;
  readonly streamStatus: 'connected' | 'reconnecting';
  readonly onChangeView: (view: AppViewKind) => void;
  readonly onOpenNewOrder: () => void;
  readonly onOpenImportCsv: () => void;
}

export function TelemetryHeader(props: TelemetryHeaderProps) {
  return (
    <header class="cf-header">
      <div class="cf-header-left">
        <div class="cf-brand">
          <svg class="cf-logo" viewBox="0 0 32 32" fill="none" aria-hidden="true">
            <rect x="2" y="2" width="28" height="28" rx="8" stroke="currentColor" stroke-width="2.2" />
            <path d="M9 12h14M9 17h9M9 22h5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" />
            <circle cx="22" cy="20" r="3.2" fill="currentColor" />
          </svg>
          <h1 class="cf-title">ClearFlow</h1>
        </div>

        <nav class="cf-nav" aria-label="Primary navigation">
          <button
            type="button"
            class={props.activeView === 'orders' ? 'cf-nav-btn cf-nav-btn-active' : 'cf-nav-btn'}
            aria-current={props.activeView === 'orders' ? 'page' : undefined}
            onClick={() => props.onChangeView('orders')}
          >
            Orders
          </button>
          <button
            type="button"
            class={props.activeView === 'reports' ? 'cf-nav-btn cf-nav-btn-active' : 'cf-nav-btn'}
            aria-current={props.activeView === 'reports' ? 'page' : undefined}
            onClick={() => props.onChangeView('reports')}
          >
            Reports
          </button>
        </nav>
      </div>

      <div class="cf-header-right">
        <span class="cf-live-indicator" aria-live="polite">
          <span class={props.streamStatus === 'connected' ? 'cf-dot' : 'cf-dot cf-dot-warn'} />
          {props.streamStatus === 'connected' ? 'Live updates' : 'Reconnecting'}
        </span>
        <button type="button" class="cf-btn" onClick={props.onOpenImportCsv}>
          Import CSV
        </button>
        <button type="button" class="cf-btn cf-btn-primary" onClick={props.onOpenNewOrder}>
          + New Order
        </button>
      </div>
    </header>
  );
}
